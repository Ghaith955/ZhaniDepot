"""ZHANI DEPOT launcher for the all-in-one folder (runs with the bundled Python in runtime/).

    start.py               start the app (first-time setup if needed)
    start.py --install     setup + desktop shortcut + optional start with Windows
    start.py --password    change the owner username / password
    start.py --diagnostic  write diagnostic.txt for support
"""
import datetime
import getpass
import os
import platform
import secrets
import socket
import sqlite3
import subprocess
import sys
import traceback
import urllib.error
import urllib.request
import webbrowser
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / 'config' / 'settings.env'
DATA = ROOT / 'data'
DB = DATA / 'depot.sqlite3'
LOGS = DATA / 'logs'
BACKUPS = ROOT / 'backups'
SERVER = ROOT / 'app' / 'server'
FRONTEND = ROOT / 'app' / 'frontend'
KEEP_BACKUPS = 14


def say(s=''):
    print(s, flush=True)


class Fail(Exception):
    pass


# ── config file (KEY=value lines) ───────────────────────────────────
def read_config():
    if not CONFIG.exists():
        return None
    cfg = {}
    for line in CONFIG.read_text(encoding='utf-8').splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            k, v = line.split('=', 1)
            cfg[k.strip()] = v.strip()
    return cfg


def write_config(cfg):
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text('\n'.join([
        '# Configuration ZHANI DEPOT - ne partagez pas ce fichier.',
        "# Port de l'application (adresse http://localhost:PORT).",
        f"PORT={cfg['PORT']}",
        '# Identifiants : utilisez "Changer le mot de passe.bat" pour les modifier.',
        f"OWNER_USERNAME={cfg['OWNER_USERNAME']}",
        f"OWNER_PASSWORD_HASH={cfg['OWNER_PASSWORD_HASH']}",
        f"SECRET_KEY={cfg['SECRET_KEY']}",
        '',
    ]), encoding='utf-8')


def hash_password(password):
    # Django's default hasher; needs no Django settings, so it works before the app is configured
    from django.contrib.auth.hashers import PBKDF2PasswordHasher
    hasher = PBKDF2PasswordHasher()
    return hasher.encode(password, hasher.salt())


def set_credentials(cfg):
    say('=== Identifiants du proprietaire ===')
    current = cfg.get('OWNER_USERNAME', '')
    user = ''
    while not user:
        user = input(f"Nom d'utilisateur{f' [{current}]' if current else ''} : ").strip() or current
    while True:
        pw = getpass.getpass('Mot de passe (6 caracteres minimum, invisible pendant la saisie) : ')
        if len(pw) < 6:
            say('  Trop court, recommencez.')
            continue
        if getpass.getpass('Confirmez le mot de passe : ') != pw:
            say('  Les mots de passe ne correspondent pas.')
            continue
        break
    # new secret key: everyone currently logged in has to log in again
    return {**cfg, 'OWNER_USERNAME': user, 'OWNER_PASSWORD_HASH': hash_password(pw), 'SECRET_KEY': secrets.token_urlsafe(48)}


def ensure_config(force_credentials=False):
    cfg = read_config()
    if cfg and not force_credentials:
        return cfg
    cfg = cfg or {'PORT': '5000'}
    if not cfg.get('OWNER_USERNAME'):
        say('Premiere utilisation : choisissez vos identifiants de connexion.')
        say()
    cfg = set_credentials(cfg)
    write_config(cfg)
    say('Identifiants enregistres.')
    say()
    return cfg


# ── shortcuts ────────────────────────────────────────────────────────
def make_shortcut(folder, name):
    q = lambda s: str(s).replace("'", "''")
    ps = (f"$d=[Environment]::GetFolderPath('{folder}');"
          f"$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d '{q(name)}.lnk'));"
          f"$s.TargetPath='{q(ROOT / 'ZhaniDepot.bat')}';$s.WorkingDirectory='{q(ROOT)}';"
          f"$s.IconLocation='{q(ROOT / 'ZhaniDepot.ico')},0';$s.Save()")
    r = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return r.returncode == 0


# ── daily backup: consistent SQLite copy, zipped ────────────────────
def backup():
    if not DB.exists():
        return
    day = datetime.date.today().isoformat()
    dest = BACKUPS / f'{day}.zip'
    if dest.exists():
        return                                    # one backup per day
    BACKUPS.mkdir(parents=True, exist_ok=True)
    tmp_db = BACKUPS / f'{day}.sqlite3.partial'
    tmp_zip = BACKUPS / f'{day}.zip.partial'
    src = sqlite3.connect(DB)
    dst = sqlite3.connect(tmp_db)
    try:
        src.backup(dst)                           # safe even if the database is in use
    finally:
        dst.close()
        src.close()
    with zipfile.ZipFile(tmp_zip, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(tmp_db, 'depot.sqlite3')
    tmp_db.unlink()
    tmp_zip.replace(dest)
    say(f'Sauvegarde du jour creee : backups\\{dest.name}')
    old = sorted(p for p in BACKUPS.glob('????-??-??.zip'))
    for p in old[:max(0, len(old) - KEEP_BACKUPS)]:
        p.unlink()


# ── helpers ─────────────────────────────────────────────────────────
def port_in_use(port):
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(('127.0.0.1', int(port))) == 0


def is_our_app(port):
    try:
        urllib.request.urlopen(f'http://127.0.0.1:{port}/api/settings', timeout=2)
    except urllib.error.HTTPError as e:
        return e.code == 401
    except OSError:
        return False
    return False


def tail(path, n=20):
    try:
        return '\n'.join(Path(path).read_text(encoding='utf-8', errors='replace').strip().splitlines()[-n:])
    except OSError:
        return ''


def django_env(cfg):
    os.environ.update({
        'DJANGO_SETTINGS_MODULE': 'depot.settings',
        'SECRET_KEY': cfg['SECRET_KEY'],
        'OWNER_USERNAME': cfg['OWNER_USERNAME'],
        'OWNER_PASSWORD_HASH': cfg['OWNER_PASSWORD_HASH'],
        'DATA_DIR': str(DATA),
        'FRONTEND_DIR': str(FRONTEND),
        'LOG_FILE': str(LOGS / 'app.log'),
        'DEBUG': '0',
    })


# ── start ───────────────────────────────────────────────────────────
def start(cfg):
    port = int(cfg.get('PORT') or 5000)
    url = f'http://localhost:{port}'
    if is_our_app(port):
        say('ZHANI DEPOT est deja lance. Ouverture du navigateur...')
        webbrowser.open(url)
        return
    if port_in_use(port):
        raise Fail(f'le port {port} est utilise par un autre programme. Changez PORT dans config\\settings.env.')

    DATA.mkdir(parents=True, exist_ok=True)
    LOGS.mkdir(parents=True, exist_ok=True)
    try:
        backup()
    except Exception as e:
        say(f'Attention : la sauvegarde a echoue ({e}).')

    say("Demarrage de l'application...")
    django_env(cfg)
    sys.path.insert(0, str(SERVER))
    import serve

    def ready():
        webbrowser.open(url)
        say()
        say('==============================================================')
        say(f'  ZHANI DEPOT fonctionne :  {url}')
        say('  Laissez cette fenetre ouverte (vous pouvez la reduire).')
        say('  Pour arreter : fermez cette fenetre ou appuyez sur Ctrl+C.')
        say('==============================================================')

    serve.run(port, on_ready=ready)


# ── diagnostic report ───────────────────────────────────────────────
def diagnostic():
    lines = []
    add = lambda k, v: lines.append(f'{k:<26}: {v}')

    def ps(cmd):
        r = subprocess.run(['powershell', '-NoProfile', '-Command', cmd], capture_output=True, text=True)
        return r.stdout.strip() or '(inconnu)'

    add('Date', datetime.datetime.now().isoformat(timespec='seconds'))
    add('Dossier', ROOT)
    add('Windows', ps("(Get-CimInstance Win32_OperatingSystem | % { $_.Caption + ' ' + $_.Version + ' ' + $_.OSArchitecture })"))
    add('Processeur', ps('(Get-CimInstance Win32_Processor | Select-Object -First 1).Name'))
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
        (DATA / 'write-test.tmp').write_text('ok')
        (DATA / 'write-test.tmp').unlink()
        add('Ecriture dans data', 'ok')
    except OSError as e:
        add('Ecriture dans data', f'IMPOSSIBLE - {e}')
    if DB.exists():
        try:
            with sqlite3.connect(DB) as c:
                add('Base de donnees', f"{DB.stat().st_size // 1024} Ko, verification : {c.execute('PRAGMA integrity_check').fetchone()[0]}")
        except sqlite3.Error as e:
            add('Base de donnees', f'ERREUR {e}')
    else:
        add('Base de donnees', 'pas encore creee')
    cfg = read_config()
    add('Configuration', 'ok' if cfg else 'absente (lancez Installer.bat)')
    if cfg:
        port = cfg.get('PORT', '5000')
        add(f'Port {port}', 'ZHANI DEPOT lance' if is_our_app(port) else ('OCCUPE par un autre programme' if port_in_use(port) else 'libre'))
    lines += ['', '--- Fin du journal data\\logs\\app.log ---', tail(LOGS / 'app.log', 30) or '(vide)']
    report = '\r\n'.join(str(l) for l in lines)
    (ROOT / 'diagnostic.txt').write_text(report, encoding='utf-8')
    say(report)
    say()
    say('Rapport enregistre dans : diagnostic.txt')


# ── main ────────────────────────────────────────────────────────────
def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ''
    if mode == '--diagnostic':
        return diagnostic()
    if mode == '--password':
        ensure_config(force_credentials=True)
        say('Si ZHANI DEPOT est ouvert, fermez-le puis relancez-le pour appliquer le changement.')
        return
    cfg = ensure_config()
    if mode == '--install':
        say('Raccourci "ZHANI DEPOT" cree sur le Bureau.' if make_shortcut('Desktop', 'ZHANI DEPOT')
            else 'Impossible de creer le raccourci sur le Bureau.')
        if input('Lancer ZHANI DEPOT automatiquement au demarrage de Windows ? (o/n) : ').strip().lower()[:1] in ('o', 'y'):
            say('Demarrage automatique active.' if make_shortcut('Startup', 'ZHANI DEPOT')
                else "Impossible d'activer le demarrage automatique.")
        say()
        say('Installation terminee. Lancement de ZHANI DEPOT...')
        say()
    start(cfg)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Fail as e:
        say()
        say(f'ERREUR : {e}')
        sys.exit(1)
    except Exception:
        say()
        say('ERREUR inattendue :')
        say(traceback.format_exc())
        try:
            LOGS.mkdir(parents=True, exist_ok=True)
            with open(LOGS / 'launcher-error.log', 'a', encoding='utf-8') as f:
                f.write(f'\n[{datetime.datetime.now().isoformat()}]\n{traceback.format_exc()}')
        except OSError:
            pass
        say('Lancez "Diagnostic.bat" et envoyez le fichier diagnostic.txt a votre fournisseur.')
        sys.exit(1)
