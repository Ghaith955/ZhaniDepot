"""Builds the all-in-one folder to give to the client.

    server\\.venv\\Scripts\\python tools\\build_release.py

Output: release/ZhaniDepot/ (copy this folder) and release/ZhaniDepot.zip
Needs: Node.js (to build the React app) and internet access the first time (portable Python download).
Set NO_ZIP=1 to skip the zip.
"""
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
OUT = OUT_PARENT / 'ZhaniDepot'
TEMPLATE = ROOT / 'tools' / 'release'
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
    (OUT_PARENT / 'ZhaniDepot.zip').unlink(missing_ok=True)
    OUT.mkdir(parents=True)

    step('Building the frontend')
    run(f'npx vite build --outDir "{OUT / "app" / "frontend"}" --emptyOutDir', cwd=ROOT / 'frontend')

    step('Copying the Django server')
    shutil.copytree(ROOT / 'server', OUT / 'app' / 'server',
                    ignore=lambda d, names: [n for n in names if n in SERVER_SKIP or n.endswith('.pyc')])

    step(f'Portable Python {PY_VERSION}')
    runtime = OUT / 'runtime'
    with zipfile.ZipFile(python_zip()) as z:
        z.extractall(runtime)
    # Where the portable Python looks for modules (relative to runtime\)
    (runtime / f'{PY_TAG}._pth').write_text(
        f'{PY_TAG}.zip\n.\nLib\\site-packages\n..\\app\\server\n', encoding='ascii')

    step('Installing Django and waitress into the portable Python')
    run([sys.executable, '-m', 'pip', 'install', '--quiet', '--disable-pip-version-check',
         '--target', str(runtime / 'Lib' / 'site-packages'),
         '--only-binary=:all:', '--platform', 'win_amd64', '--python-version', PY_VERSION.rsplit('.', 1)[0],
         '--implementation', 'cp', '-r', str(ROOT / 'server' / 'requirements.txt')])

    step('Pre-compiling Python files (faster start)')
    run([str(runtime / 'python.exe'), '-m', 'compileall', '-q', '-j', '0',
         str(runtime / 'Lib' / 'site-packages'), str(OUT / 'app' / 'server')])

    step('Copying launcher, scripts and guide')
    shutil.copytree(TEMPLATE / 'launcher', OUT / 'launcher', ignore=shutil.ignore_patterns('__pycache__'))
    for f in TEMPLATE.iterdir():
        if f.suffix.lower() in ('.bat', '.txt'):   # Windows line endings (cmd.exe and Notepad expect CRLF)
            text = f.read_text(encoding='utf-8').replace('\r\n', '\n').replace('\n', '\r\n')
            (OUT / f.name).write_bytes(text.encode('utf-8'))
        elif f.is_file():                          # e.g. ZhaniDepot.ico
            shutil.copy2(f, OUT / f.name)
    for d in ('data', 'backups', 'config'):
        (OUT / d).mkdir()

    if not os.environ.get('NO_ZIP'):
        step('Creating release\\ZhaniDepot.zip')
        tar = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'tar.exe'
        run([str(tar), '-a', '-c', '-f', 'ZhaniDepot.zip', 'ZhaniDepot'], cwd=OUT_PARENT)

    size = sum(p.stat().st_size for p in OUT.rglob('*') if p.is_file())
    print(f'\nDone: {OUT.relative_to(ROOT)} ({size / 1e6:.0f} MB)')


if __name__ == '__main__':
    main()
