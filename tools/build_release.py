"""Builds the all-in-one folder to give to the client.

    server\\.venv\\Scripts\\python tools\\build_release.py

Output:
    release/ZhaniEaux/                          the folder to give (copy it to the client PC)
    release/ZhaniEaux.zip                       the same folder, zipped
    release/Mise a jour Zhani Eaux <ver>.zip    update package for a PC already installed: program only,
                                                never donnees/ or sauvegardes/ (and no Python unless --avec-python)
Needs: Node.js (to build the React app) and internet access the first time (portable Python download).
Set NO_ZIP=1 to skip both zips.
"""
import datetime
import hashlib
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PARENT = ROOT / 'release'
OUT = OUT_PARENT / 'ZhaniEaux'
TEMPLATE = ROOT / 'tools' / 'release'
GUIDES = ROOT / 'docs' / 'guides'
APP = OUT / 'app'
VERSION = datetime.datetime.now().strftime('%Y.%m.%d-%Hh%M')   # e.g. 2026.12.04-15h20
CACHE = ROOT / 'tools' / 'cache'

# Official Windows "embeddable" Python from python.org (signed by the Python Software Foundation)
PY_VERSION = '3.11.9'
PY_URL = f'https://www.python.org/ftp/python/{PY_VERSION}/python-{PY_VERSION}-embed-amd64.zip'
PY_SHA256 = '009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b'
PY_TAG = 'python311'

SERVER_SKIP = {'.venv', '.env', 'data', '__pycache__', 'tests.py', '.gitignore'}


def step(s):
    print(f'\n> {s}', flush=True)


def run(cmd, cwd=None):
    subprocess.run(cmd, cwd=cwd, check=True, shell=isinstance(cmd, str))


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def python_zip():
    CACHE.mkdir(parents=True, exist_ok=True)
    z = CACHE / f'python-{PY_VERSION}-embed-amd64.zip'
    if not z.exists():
        print(f'  downloading {PY_URL}')
        urllib.request.urlretrieve(PY_URL, z.with_suffix('.partial'))
        z.with_suffix('.partial').replace(z)
    if sha256(z) != PY_SHA256:
        z.unlink()
        sys.exit(f'Checksum mismatch for {z.name}: download deleted, run again.')
    return z


def main():
    os.chdir(ROOT)   # never sit inside the folder we are about to delete

    step(f'Cleaning {OUT.relative_to(ROOT)}')
    shutil.rmtree(OUT, ignore_errors=False) if OUT.exists() else None
    (OUT_PARENT / 'ZhaniEaux.zip').unlink(missing_ok=True)
    OUT.mkdir(parents=True)

    step('Building the frontend')
    run(f'npx vite build --outDir "{APP / "interface"}" --emptyOutDir', cwd=ROOT / 'frontend')

    step('Copying the Django server')
    shutil.copytree(ROOT / 'server', APP / 'server',
                    ignore=lambda d, names: [n for n in names if n in SERVER_SKIP or n.endswith('.pyc')])

    step(f'Portable Python {PY_VERSION}')
    runtime = APP / 'python'
    with zipfile.ZipFile(python_zip()) as z:
        z.extractall(runtime)
    # Where the portable Python looks for modules (relative to app\python\, so any drive works)
    (runtime / f'{PY_TAG}._pth').write_text(
        f'{PY_TAG}.zip\n.\nLib\\site-packages\n..\\server\n', encoding='ascii')

    step('Installing Django and waitress into the portable Python')
    run([sys.executable, '-m', 'pip', 'install', '--quiet', '--disable-pip-version-check',
         '--target', str(runtime / 'Lib' / 'site-packages'),
         '--only-binary=:all:', '--platform', 'win_amd64', '--python-version', PY_VERSION.rsplit('.', 1)[0],
         '--implementation', 'cp', '-r', str(ROOT / 'server' / 'requirements.txt')])

    step('Launcher, icon, version')
    shutil.copy2(TEMPLATE / 'launcher' / 'start.py', APP / 'start.py')
    shutil.copy2(TEMPLATE / 'ZhaniEaux.ico', APP / 'ZhaniEaux.ico')
    (APP / 'VERSION').write_text(VERSION, encoding='utf-8')

    step('Pre-compiling Python files (faster start, especially from a USB stick)')
    run([str(runtime / 'python.exe'), '-m', 'compileall', '-q', '-j', '0',
         str(runtime / 'Lib' / 'site-packages'), str(APP / 'server'), str(APP / 'start.py')])

    step('Scripts, LISEZMOI, guides, data folders')
    for f in TEMPLATE.iterdir():
        if f.suffix.lower() in ('.cmd', '.txt'):   # Windows line endings (cmd.exe and Notepad expect CRLF)
            text = f.read_text(encoding='utf-8-sig').replace('\r\n', '\n').replace('\n', '\r\n')
            bom = b'\xef\xbb\xbf' if f.suffix.lower() == '.txt' else b''   # Notepad shows the accents
            (OUT / f.name).write_bytes(bom + text.encode('utf-8'))
    if GUIDES.exists():
        shutil.copytree(GUIDES, OUT / 'Guides')
    for d in ('donnees', 'sauvegardes'):
        (OUT / d).mkdir()

    if not os.environ.get('NO_ZIP'):
        step('Creating release\\ZhaniEaux.zip')
        tar = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'tar.exe'
        run([str(tar), '-a', '-c', '-f', 'ZhaniEaux.zip', 'ZhaniEaux'], cwd=OUT_PARENT)

        with_python = '--avec-python' in sys.argv
        for old in OUT_PARENT.glob('Mise a jour Zhani Eaux*.zip'):
            old.unlink()
        update_zip = OUT_PARENT / f"Mise a jour Zhani Eaux {VERSION}{' (avec moteur)' if with_python else ''}.zip"
        step(f'Creating {update_zip.name}')
        skipped = ('donnees/', 'sauvegardes/') + (() if with_python else ('app/python/',))
        with zipfile.ZipFile(update_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
            for f in sorted(OUT.rglob('*')):
                rel = f.relative_to(OUT).as_posix()
                if f.is_file() and not rel.startswith(skipped):
                    zf.write(f, f'ZhaniEaux/{rel}')
        print(f'  {update_zip.stat().st_size / 1e6:.1f} MB')

    size = sum(p.stat().st_size for p in OUT.rglob('*') if p.is_file())
    print(f'\nDone: {OUT.relative_to(ROOT)} ({size / 1e6:.0f} MB), version {VERSION}')


if __name__ == '__main__':
    main()
