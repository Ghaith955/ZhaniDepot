"""Zhani Eaux - portable launcher. Nothing to install: everything lives in the delivered folder.

    start.py                  start the app (or reopen its window if it is already running)
    start.py --stop           stop the server cleanly
    start.py --backup         dated backup now
    start.py --restore        put a backup back (console)
    start.py --update [zip]   install an update package (console)
    start.py --password       choose / change the owner login (console)
    start.py --diagnostic     write diagnostic.txt for support (console)

Folder layout (paths computed from this file, so it works from any drive):
    <folder>\\app\\start.py, app\\python\\ (bundled Python), app\\server\\, app\\interface\\, app\\VERSION
    <folder>\\donnees\\       depot.sqlite3, settings.env (login), journal.txt
    <folder>\\sauvegardes\\   dated .zip backups
Run with pythonw.exe there is no black window: messages are Windows dialogs and go to donnees\\journal.txt.
"""
import ctypes
import datetime
import getpass
import json
import os
import platform
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

APP = Path(__file__).resolve().parent
ROOT = APP.parent
SERVER = APP / 'server'
FRONTEND = APP / 'interface'
PYTHON = APP / 'python'
ICON = APP / 'ZhaniEaux.ico'
DATA = ROOT / 'donnees'
DB = DATA / 'depot.sqlite3'
CONFIG = DATA / 'settings.env'
LOG = DATA / 'journal.txt'
STATE = DATA / 'serveur.json'        # port of the running server
STOP_FLAG = DATA / 'arreter.demande'
LAST_VERSION = DATA / 'version.txt'  # last program version that opened these data
SHORTCUT_DONE = DATA / 'raccourci-bureau.txt'
BACKUPS = ROOT / 'sauvegardes'
VERSION_FILE = APP / 'VERSION'
LAUNCH_CMD = ROOT / "Lancer l'application.cmd"
UPDATE_PREFIX = 'ZhaniEaux/'
UPDATE_PATTERN = 'Mise a jour Zhani Eaux*.zip'
UPDATED_DIRS = ('app/server', 'app/interface', 'Guides')   # replaced whole: no stale files left behind
TITLE = 'Zhani Eaux'
PORTS = range(5000, 5100)
AUTO_BACKUPS_KEPT = 30
CONSOLE = sys.stdout is not None       # False under pythonw


# ── messages ────────────────────────────────────────────────────────
def log(text):
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        with open(LOG, 'a', encoding='utf-8' if LOG.exists() else 'utf-8-sig') as f:
            f.write(f'{datetime.datetime.now():%Y-%m-%d %H:%M:%S}  {text}\n')
    except OSError:
        pass
    if CONSOLE:
        try:
            print(text, flush=True)
        except Exception:
            pass


def message(text, error=True):
    """Windows dialog in front of everything (there may be no console)."""
    ctypes.windll.user32.MessageBoxW(None, text, TITLE, (0x10 if error else 0x40) | 0x10000 | 0x40000)


def ask(text):
    return ctypes.windll.user32.MessageBoxW(None, text, TITLE, 0x4 | 0x20 | 0x10000 | 0x40000) == 6


def fail(text, detail=None):
    log('ERREUR : ' + text + (f'\n{detail}' if detail else ''))
    message(text + '\n\nDétail enregistré dans : donnees\\journal.txt')
    sys.exit(1)


def pause():
    if CONSOLE:
        input('\n  Appuyez sur Entrée pour fermer.')


# ── login settings (KEY=value lines) ────────────────────────────────
def read_config():
    if not CONFIG.exists():
        return None
    cfg = {}
    for line in CONFIG.read_text(encoding='utf-8').splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            k, v = line.split('=', 1)
            cfg[k.strip()] = v.strip()
    return cfg if cfg.get('OWNER_PASSWORD_HASH') else None


def write_config(cfg):
    DATA.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text('\n'.join([
        '# Configuration Zhani Eaux - ne partagez pas ce fichier.',
        '# Identifiants : utilisez "Changer le mot de passe" pour les modifier.',
        f"OWNER_USERNAME={cfg['OWNER_USERNAME']}",
        f"OWNER_PASSWORD_HASH={cfg['OWNER_PASSWORD_HASH']}",
        f"SECRET_KEY={cfg['SECRET_KEY']}",
        '# Port preferé (un autre est choisi automatiquement s\'il est occupé).',
        f"PORT={cfg.get('PORT', '5000')}",
        '',
    ]), encoding='utf-8')


def set_credentials(cfg):
    from django.contrib.auth.hashers import PBKDF2PasswordHasher   # needs no Django settings
    print('\n  IDENTIFIANTS DE ZHANI EAUX\n')
    current = cfg.get('OWNER_USERNAME', '')
    user = ''
    while not user:
        user = input(f"  Nom d'utilisateur{f' [{current}]' if current else ''} : ").strip() or current
    while True:
        pw = getpass.getpass('  Mot de passe (6 caractères minimum, invisible pendant la saisie) : ')
        if len(pw) < 6:
            print('  Trop court, recommencez.')
            continue
        if getpass.getpass('  Confirmez le mot de passe : ') != pw:
            print('  Les mots de passe ne correspondent pas.')
            continue
        break
    hasher = PBKDF2PasswordHasher()
    # new secret key: everyone logged in has to log in again
    return {**cfg, 'OWNER_USERNAME': user, 'OWNER_PASSWORD_HASH': hasher.encode(pw, hasher.salt()),
            'SECRET_KEY': secrets.token_urlsafe(48)}


def change_password():
    check_folder()
    first = read_config() is None
    write_config(set_credentials(read_config() or {}))
    log('Identifiants enregistrés.')
    if not first and running_port():
        stop(quiet=True)
        print("\n  Zhani Eaux a été arrêté : relancez-le avec « Lancer l'application ».")


# ── is it already running? ──────────────────────────────────────────
def responds(port):
    try:
        urllib.request.urlopen(f'http://127.0.0.1:{port}/api/settings', timeout=2)
        return True
    except urllib.error.HTTPError:
        return True        # 401: the server answers
    except Exception:
        return False


def running_port():
    try:
        port = json.loads(STATE.read_text(encoding='utf-8'))['port']
    except Exception:
        return None
    return port if responds(port) else None


def free_port(preferred):
    for port in ([preferred] if preferred in PORTS else []) + list(PORTS):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('127.0.0.1', port))
                return port
            except OSError:
                continue
    return None


# ── backups ─────────────────────────────────────────────────────────
def make_backup(auto=False, label=''):
    """Consistent copy of the database (even while the app runs), zipped with a date."""
    if not DB.exists():
        return None
    BACKUPS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y-%m-%d_%Hh%M')
    prefix = 'auto-' if auto else f'{label}-' if label else ''
    target = BACKUPS / f'sauvegarde-{prefix}{stamp}.zip'
    n = 2
    while target.exists():   # never overwrite a backup
        target = BACKUPS / f'sauvegarde-{prefix}{stamp}-{n}.zip'
        n += 1
    tmp = DATA / 'copie-en-cours.sqlite3'
    src, dst = sqlite3.connect(DB), sqlite3.connect(tmp)
    try:
        with dst:
            src.backup(dst)
    finally:
        src.close()
        dst.close()
    partial = target.with_suffix('.partial')
    with zipfile.ZipFile(partial, 'w', zipfile.ZIP_DEFLATED) as zf:
        zf.write(tmp, 'depot.sqlite3')
    tmp.unlink()
    partial.replace(target)
    if auto:
        for old in sorted(BACKUPS.glob('sauvegarde-auto-*.zip'))[:-AUTO_BACKUPS_KEPT]:
            old.unlink()
    return target


def daily_backup():
    today = datetime.date.today().isoformat()
    if DB.exists() and not any(BACKUPS.glob(f'sauvegarde-*{today}_*.zip')):
        log(f'Sauvegarde automatique du jour : {make_backup(auto=True).name}')


def current_version():
    try:
        return VERSION_FILE.read_text(encoding='utf-8').strip()
    except OSError:
        return 'inconnue'


def backup_if_new_version():
    """After an update, back up BEFORE the database is migrated to the new version."""
    version = current_version()
    last = LAST_VERSION.read_text(encoding='utf-8').strip() if LAST_VERSION.exists() else None
    if last == version:
        return
    if DB.exists():
        log(f"Nouvelle version {version} (avant : {last or 'inconnue'}). "
            f"Sauvegarde : {make_backup(label='avant-mise-a-jour').name}")
    LAST_VERSION.write_text(version, encoding='utf-8')


# ── folder checks ───────────────────────────────────────────────────
def adopt_old_layout():
    """Folders from the first release (data\\, config\\) are moved into donnees\\ once."""
    old_db, old_cfg = ROOT / 'data' / 'depot.sqlite3', ROOT / 'config' / 'settings.env'
    if old_db.exists() and not DB.exists():
        old_db.replace(DB)
        log('Base reprise depuis l\'ancien dossier data.')
    if old_cfg.exists() and not CONFIG.exists():
        old_cfg.replace(CONFIG)


def check_folder():
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        BACKUPS.mkdir(parents=True, exist_ok=True)
        probe = DATA / '.ecriture'
        probe.write_text('ok', encoding='utf-8')
        probe.unlink()
    except OSError as exc:
        fail("Impossible d'écrire dans le dossier de Zhani Eaux (clé verrouillée ou en lecture seule ?).\n"
             'Copiez le dossier sur le PC puis relancez.', repr(exc))
    for needed in (PYTHON / 'python.exe', SERVER / 'manage.py', FRONTEND / 'index.html'):
        if not needed.exists():
            fail(f'Fichier manquant : {needed.relative_to(ROOT)}.\nRecopiez le dossier Zhani Eaux complet.')
    adopt_old_layout()


def on_usb_stick():
    return ctypes.windll.kernel32.GetDriveTypeW(str(ROOT)[:3]) == 2   # DRIVE_REMOVABLE


# ── app window and desktop shortcut ─────────────────────────────────
def open_app(port):
    url = f'http://localhost:{port}/'
    if os.environ.get('ZHANI_SANS_NAVIGATEUR'):   # automated tests
        return
    # its own window, like a desktop program (Edge ships with Windows 10 and 11)
    profile = Path(os.environ.get('LOCALAPPDATA', str(DATA))) / 'ZhaniEaux' / 'navigateur'
    candidates = [
        Path(os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)')) / 'Microsoft/Edge/Application/msedge.exe',
        Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'Microsoft/Edge/Application/msedge.exe',
        Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'Google/Chrome/Application/chrome.exe',
        Path(os.environ.get('LOCALAPPDATA', '')) / 'Google/Chrome/Application/chrome.exe',
    ]
    browser = next((c for c in candidates if c.exists()), None)
    if browser:
        subprocess.Popen([str(browser), f'--app={url}', f'--user-data-dir={profile}',
                          '--no-first-run', '--no-default-browser-check'], close_fds=True)
    else:
        import webbrowser
        webbrowser.open(url)


def desktop_shortcut():
    """'Zhani Eaux' shortcut on the Desktop, once per folder location; never from a USB stick."""
    if on_usb_stick():
        return
    try:
        if SHORTCUT_DONE.exists() and SHORTCUT_DONE.read_text(encoding='utf-8').strip() == str(ROOT):
            return
        # paths passed through the environment: no quoting trouble with the apostrophe in "Lancer l'application"
        env = dict(os.environ, ZE_TARGET=str(LAUNCH_CMD), ZE_DIR=str(ROOT), ZE_ICON=str(ICON),
                   ZE_DESKTOP=os.environ.get('ZHANI_BUREAU', ''))
        script = (
            "$d = if ($env:ZE_DESKTOP) { $env:ZE_DESKTOP } else { [Environment]::GetFolderPath('Desktop') };"
            "$s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Zhani Eaux.lnk'));"
            '$s.TargetPath = $env:ZE_TARGET; $s.WorkingDirectory = $env:ZE_DIR;'
            "$s.IconLocation = $env:ZE_ICON + ',0'; $s.WindowStyle = 7;"
            "$s.Description = 'Démarrer Zhani Eaux'; $s.Save()"
        )
        subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
                       env=env, check=True, capture_output=True, timeout=30, creationflags=0x08000000)
        SHORTCUT_DONE.write_text(str(ROOT), encoding='utf-8')
        log('Raccourci « Zhani Eaux » créé sur le Bureau.')
    except Exception as exc:   # never blocking: the app works without a shortcut
        log(f'Raccourci sur le Bureau non créé : {exc!r}')


# ── commands ────────────────────────────────────────────────────────
def start():
    check_folder()
    port = running_port()
    if port:                       # already running: just reopen the window
        open_app(port)
        return
    cfg = read_config()
    if not cfg:
        if not CONSOLE:
            fail("Aucun identifiant n'est encore choisi.\n"
                 "Double-cliquez sur « Changer le mot de passe », puis sur « Lancer l'application ».")
        write_config(cfg := set_credentials({}))
    if on_usb_stick() and not ask(
            'Zhani Eaux est lancé depuis une clé USB.\n\n'
            'Si la clé est retirée pendant l\'utilisation, les dernières données peuvent être perdues. '
            'Conseil : copiez le dossier « ZhaniEaux » sur le PC (par exemple C:\\ZhaniEaux) et lancez-le depuis là.\n\n'
            'Continuer quand même depuis la clé ?'):
        return
    try:
        preferred = int(cfg.get('PORT') or 5000)
    except ValueError:
        preferred = 5000
    port = free_port(preferred)
    if port is None:
        fail(f'Aucun port libre entre {PORTS.start} et {PORTS.stop - 1}.\nRedémarrez le PC puis relancez.')
    if port != preferred:          # keep it: the open window and saved login stay valid next time
        write_config({**cfg, 'PORT': str(port)})

    log('Démarrage de Zhani Eaux…')
    (DATA / 'logs').mkdir(parents=True, exist_ok=True)
    os.environ.update({
        'DJANGO_SETTINGS_MODULE': 'depot.settings',
        'SECRET_KEY': cfg['SECRET_KEY'],
        'OWNER_USERNAME': cfg['OWNER_USERNAME'],
        'OWNER_PASSWORD_HASH': cfg['OWNER_PASSWORD_HASH'],
        'DATA_DIR': str(DATA),
        'FRONTEND_DIR': str(FRONTEND),
        'LOG_FILE': str(DATA / 'logs' / 'app.log'),
        'DEBUG': '0',
    })
    sys.path.insert(0, str(SERVER))
    try:
        backup_if_new_version()
        daily_backup()
        import django
        django.setup()
        from django.core.management import call_command
        call_command('migrate', interactive=False, verbosity=0)
    except Exception as exc:
        if 'locked' in str(exc).lower() or isinstance(exc, sqlite3.OperationalError):
            fail('La base de données est occupée ou illisible.\n'
                 'Fermez les autres fenêtres de Zhani Eaux, attendez quelques secondes et relancez.', traceback.format_exc())
        fail("Zhani Eaux n'a pas pu démarrer.", traceback.format_exc())

    from waitress import create_server
    from depot.wsgi import application
    try:
        server = create_server(application, host='127.0.0.1', port=port, threads=8)
    except OSError:
        fail(f"Le port {port} vient d'être pris par un autre programme.\nRelancez Zhani Eaux.", traceback.format_exc())
    threading.Thread(target=server.run, daemon=True).start()
    for _ in range(60):
        if responds(port):
            break
        time.sleep(0.25)
    STATE.write_text(json.dumps({'port': port, 'pid': os.getpid()}), encoding='utf-8')
    STOP_FLAG.unlink(missing_ok=True)
    open_app(port)
    desktop_shortcut()
    log(f'Zhani Eaux est en marche : http://localhost:{port}/  (version {current_version()})')
    if CONSOLE:
        print("\n  Ne fermez pas cette fenêtre pendant l'utilisation.")
        print("  Pour arrêter : « Arrêter l'application », ou fermez cette fenêtre.\n", flush=True)
    try:
        while not STOP_FLAG.exists():
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    server.close()
    STATE.unlink(missing_ok=True)
    STOP_FLAG.unlink(missing_ok=True)
    log('Zhani Eaux arrêté.')


def stop(quiet=False):
    port = running_port()
    if not port:
        STATE.unlink(missing_ok=True)
        if not quiet:
            message("Zhani Eaux n'était pas en marche.", error=False)
        return True
    STOP_FLAG.write_text('stop', encoding='utf-8')
    for _ in range(40):
        if not responds(port):
            break
        time.sleep(0.25)
    if responds(port):
        if not quiet:
            message('Zhani Eaux ne répond pas à l\'arrêt.\nRedémarrez le PC.')
        return False
    if not quiet:
        message('Zhani Eaux est arrêté. Vous pouvez fermer sa fenêtre.', error=False)
    return True


def backup():
    check_folder()
    if not DB.exists():
        message("Il n'y a encore rien à sauvegarder : lancez d'abord Zhani Eaux une fois.", error=False)
        return
    path = make_backup()
    log(f'Sauvegarde manuelle : {path.name}')
    message(f'Sauvegarde créée :\n{path}\n\nConseil : copiez aussi le dossier « sauvegardes » sur une clé USB.',
            error=False)


def backup_label(f):
    return (f.stem.replace('sauvegarde-', '').replace('auto-', '(auto) ')
            .replace('avant-mise-a-jour-', '(avant mise à jour) ').replace('avant-restauration-', '(avant restauration) '))


def restore():
    check_folder()
    files = sorted(BACKUPS.glob('*.zip'), key=lambda f: f.stat().st_mtime, reverse=True)[:20]
    print('\n  RESTAURER UNE SAUVEGARDE DE ZHANI EAUX\n')
    if not files:
        print('  Aucune sauvegarde dans le dossier « sauvegardes ».')
        return pause()
    for i, f in enumerate(files, 1):
        print(f'   {i:2d}.  {backup_label(f)}')
    choice = input('\n  Numéro de la sauvegarde à remettre (Entrée = annuler) : ').strip()
    if not choice.isdigit() or not 1 <= int(choice) <= len(files):
        print("  Annulé, rien n'a changé.")
        return pause()
    chosen = files[int(choice) - 1]
    print(f'\n  Les données actuelles seront remplacées par : {chosen.name}')
    print('  (une copie des données actuelles est faite avant, par sécurité)')
    if input('  Tapez OUI pour confirmer : ').strip().upper() != 'OUI':
        print("  Annulé, rien n'a changé.")
        return pause()
    try:
        zf = zipfile.ZipFile(chosen)
    except zipfile.BadZipFile:
        fail(f'{chosen.name} est abîmé.')
    with zf:
        if 'depot.sqlite3' not in zf.namelist():
            fail(f"{chosen.name} n'est pas une sauvegarde de Zhani Eaux.")
        if not stop(quiet=True):
            fail("Arrêtez d'abord Zhani Eaux, puis relancez la restauration.")
        safety = make_backup(label='avant-restauration')
        if safety:
            print(f'  Copie de sécurité des données actuelles : {safety.name}')
        tmp = DATA / 'restauration.sqlite3'
        tmp.write_bytes(zf.read('depot.sqlite3'))
    c = sqlite3.connect(tmp)   # closed explicitly: "with" only commits, and Windows keeps the file locked
    try:
        ok = c.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
    finally:
        c.close()
    if not ok:
        tmp.unlink()
        fail(f"{chosen.name} est abîmée : rien n'a changé.")
    for side in ('-wal', '-shm'):
        DB.with_name(DB.name + side).unlink(missing_ok=True)
    tmp.replace(DB)
    log(f'Restauration de {chosen.name}')
    print(f'\n  Terminé : les données de {chosen.name} sont remises en place.')
    print("  Relancez Zhani Eaux avec « Lancer l'application ».")
    pause()


def find_update(arg):
    if arg:
        return Path(arg.strip('"'))
    places = [ROOT, ROOT.parent, Path.home() / 'Downloads', Path.home() / 'Téléchargements', Path.home() / 'Desktop']
    found = [f for d in places if d.is_dir() for f in d.glob(UPDATE_PATTERN)]
    return max(found, key=lambda f: f.stat().st_mtime) if found else None


def update(arg=None):
    """Replaces the program (app, Guides, scripts) with the package's. Data and backups are never touched."""
    def done(text):
        print('\n  ' + text)
        pause()

    check_folder()
    print('\n  MISE À JOUR DE ZHANI EAUX\n')
    package = find_update(arg)
    if not package or not package.is_file():
        return done('Aucun paquet « Mise a jour Zhani Eaux….zip » trouvé.\n'
                    '  Glissez le fichier .zip sur « Mettre à jour », ou mettez-le dans le dossier ZhaniEaux.')
    try:
        zf = zipfile.ZipFile(package)
    except zipfile.BadZipFile:
        return done(f'{package.name} est abîmé (téléchargement incomplet ?). Téléchargez-le à nouveau.')
    with zf:
        names = zf.namelist()
        if UPDATE_PREFIX + 'app/VERSION' not in names:
            return done(f"{package.name} n'est pas une mise à jour de Zhani Eaux.")
        for name in names:
            rel = Path(name[len(UPDATE_PREFIX):]) if name.startswith(UPDATE_PREFIX) else None
            if rel is None or '..' in rel.parts or rel.is_absolute() or (rel.parts and rel.parts[0] in ('donnees', 'sauvegardes')):
                return done(f"{package.name} contient un chemin interdit ({name}) : rien n'a été changé.")
        if any(n.startswith(UPDATE_PREFIX + 'app/python/') for n in names):
            return done("Cette mise à jour remplace aussi le moteur Python : elle s'installe à la main.\n"
                        "  Arrêtez Zhani Eaux, ouvrez le .zip et glissez son dossier « ZhaniEaux »\n"
                        '  sur le dossier actuel, puis choisissez « Remplacer ».')
        new_version = zf.read(UPDATE_PREFIX + 'app/VERSION').decode('utf-8').strip()
        print(f'  Version actuelle : {current_version()}')
        print(f'  Nouvelle version : {new_version}   ({package.name})')
        print('  Vos données (dossier donnees) et vos sauvegardes ne sont pas touchées.')
        if input('\n  Tapez OUI pour mettre à jour : ').strip().upper() != 'OUI':
            return done("Annulé, rien n'a changé.")
        if not stop(quiet=True):
            fail("Arrêtez d'abord Zhani Eaux, puis relancez la mise à jour.")
        work = ROOT / 'maj-en-cours'
        shutil.rmtree(work, ignore_errors=True)
        zf.extractall(work)
    new_root = work / UPDATE_PREFIX.rstrip('/')
    swapped = []   # (folder, old copy) to roll back on failure
    try:
        for rel in UPDATED_DIRS:
            src, dst = new_root / rel, ROOT / rel
            if not src.exists():
                continue
            old = dst.with_name(dst.name + '.ancien')
            shutil.rmtree(old, ignore_errors=True)
            if dst.exists():
                dst.rename(old)
            swapped.append((dst, old))
            src.rename(dst)
        for f in new_root.rglob('*'):   # the rest file by file: start.py, VERSION, .cmd, LISEZMOI...
            rel = f.relative_to(new_root)
            if f.is_file() and not any(rel.as_posix().startswith(d + '/') for d in UPDATED_DIRS):
                (ROOT / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, ROOT / rel)
    except OSError:
        for dst, old in reversed(swapped):
            shutil.rmtree(dst, ignore_errors=True)
            if old.exists():
                old.rename(dst)
        shutil.rmtree(work, ignore_errors=True)
        fail("La mise à jour n'a pas pu être copiée (fichier ouvert ou antivirus ?).\n"
             "Rien n'a changé. Redémarrez le PC et réessayez.", traceback.format_exc())
    for _, old in swapped:
        shutil.rmtree(old, ignore_errors=True)
    shutil.rmtree(work, ignore_errors=True)
    log(f'Mise à jour installée : {new_version} ({package.name})')
    print(f'\n  Mise à jour {new_version} installée.')
    print('  Zhani Eaux redémarre ; une sauvegarde est faite avant d\'adapter la base.')
    if not os.environ.get('ZHANI_SANS_NAVIGATEUR'):
        os.startfile(LAUNCH_CMD)
    pause()


def diagnostic():
    lines = []
    add = lambda k, v: lines.append(f'{k:<26}: {v}')

    def ps(cmd):
        r = subprocess.run(['powershell', '-NoProfile', '-Command', cmd], capture_output=True, text=True)
        return r.stdout.strip() or '(inconnu)'

    add('Date', datetime.datetime.now().isoformat(timespec='seconds'))
    add('Version', current_version())
    add('Dossier', ROOT)
    add('Clé USB', 'oui' if on_usb_stick() else 'non')
    add('Windows', ps("(Get-CimInstance Win32_OperatingSystem | % { $_.Caption + ' ' + $_.Version + ' ' + $_.OSArchitecture })"))
    add('Python', f'{platform.python_version()} ({platform.architecture()[0]})')
    add('SQLite', sqlite3.sqlite_version)
    try:
        sys.path.insert(0, str(SERVER))
        import django
        add('Django', django.get_version())
    except Exception as e:
        add('Django', f'ERREUR {e}')
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        (DATA / '.ecriture').write_text('ok')
        (DATA / '.ecriture').unlink()
        add('Écriture dans donnees', 'ok')
    except OSError as e:
        add('Écriture dans donnees', f'IMPOSSIBLE - {e}')
    if DB.exists():
        try:
            with sqlite3.connect(DB) as c:
                add('Base de données', f"{DB.stat().st_size // 1024} Ko, vérification : {c.execute('PRAGMA integrity_check').fetchone()[0]}")
        except sqlite3.Error as e:
            add('Base de données', f'ERREUR {e}')
    else:
        add('Base de données', 'pas encore créée')
    add('Identifiants', 'ok' if read_config() else 'absents (lancez « Changer le mot de passe »)')
    port = running_port()
    add('Serveur', f'en marche sur le port {port}' if port else 'arrêté')
    add('Sauvegardes', f"{len(list(BACKUPS.glob('*.zip')))} fichier(s)" if BACKUPS.exists() else 'aucune')

    def tail(path, n):
        try:
            return '\n'.join(Path(path).read_text(encoding='utf-8-sig', errors='replace').strip().splitlines()[-n:])
        except OSError:
            return ''
    lines += ['', '--- Fin de donnees\\journal.txt ---', tail(LOG, 30) or '(vide)',
              '', '--- Fin de donnees\\logs\\app.log ---', tail(DATA / 'logs' / 'app.log', 30) or '(vide)']
    report = '\r\n'.join(str(l) for l in lines)
    (ROOT / 'diagnostic.txt').write_text(report, encoding='utf-8-sig')
    print(report)
    print('\n  Rapport enregistré dans : diagnostic.txt (à envoyer à votre fournisseur)')
    pause()


if __name__ == '__main__':
    os.chdir(ROOT)
    if not CONSOLE:   # pythonw: no console, server errors go to the journal
        try:
            DATA.mkdir(parents=True, exist_ok=True)
            sys.stdout = sys.stderr = open(LOG, 'a', encoding='utf-8' if LOG.exists() else 'utf-8-sig', buffering=1)
        except OSError:
            sys.stdout = sys.stderr = open(os.devnull, 'w', encoding='utf-8')
        CONSOLE = False
    command = sys.argv[1] if len(sys.argv) > 1 else ''
    try:
        {'--stop': stop, '--backup': backup, '--restore': restore, '--password': change_password,
         '--diagnostic': diagnostic}.get(command, start)() if command != '--update' \
            else update(sys.argv[2] if len(sys.argv) > 2 else None)
    except SystemExit:
        raise
    except KeyboardInterrupt:
        pass
    except Exception:
        fail('Erreur inattendue dans Zhani Eaux.', traceback.format_exc())
