"""
Django settings for the depot app.

Configuration comes from environment variables. For development they can be put in
server/.env (KEY=value lines); real environment variables always win.
  SECRET_KEY            signs login tokens (change it = everyone is logged out)
  OWNER_USERNAME        the only account
  OWNER_PASSWORD_HASH   create with:  python manage.py set_owner
  DATA_DIR              folder holding the SQLite database (default: server/data)
  FRONTEND_DIR          built React app to serve (packaged version); unset in development
  DEBUG                 1 for development
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file(path):
    if not path.exists():
        return
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            key, value = line.split('=', 1)
            os.environ.setdefault(key.strip(), value.strip())


_load_env_file(BASE_DIR / '.env')

DEBUG = os.environ.get('DEBUG', '0') == '1'
SECRET_KEY = os.environ.get('SECRET_KEY') or ('dev-only-insecure-key' if DEBUG else None)
if not SECRET_KEY:
    raise RuntimeError('SECRET_KEY is not set')

OWNER_USERNAME = os.environ.get('OWNER_USERNAME', 'owner')
OWNER_PASSWORD_HASH = os.environ.get('OWNER_PASSWORD_HASH', '')
TOKEN_MAX_AGE = 12 * 3600          # login lasts 12 hours

DATA_DIR = Path(os.environ.get('DATA_DIR') or BASE_DIR / 'data')
DATA_DIR.mkdir(parents=True, exist_ok=True)
FRONTEND_DIR = os.environ.get('FRONTEND_DIR') or None

ALLOWED_HOSTS = ['localhost', '127.0.0.1']

INSTALLED_APPS = ['api']

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
    'api.middleware.JsonErrorMiddleware',
]
APPEND_SLASH = False

# Development: the Vite dev server (port 5173) proxies /api, so no CORS is needed.

ROOT_URLCONF = 'depot.urls'
WSGI_APPLICATION = 'depot.wsgi.application'
TEMPLATES = []

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': DATA_DIR / 'depot.sqlite3',
        'OPTIONS': {
            'timeout': 20,
            'transaction_mode': 'IMMEDIATE',   # avoids "database is locked" between concurrent writes
            'init_command': 'PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;',
        },
    }
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

LANGUAGE_CODE = 'fr'
TIME_ZONE = 'Africa/Tunis'
USE_I18N = False
USE_TZ = True

LOG_FILE = os.environ.get('LOG_FILE')   # packaged version: errors also go to data/logs/app.log
_handlers = ['console'] + (['file'] if LOG_FILE else [])
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {'plain': {'format': '%(asctime)s %(levelname)s %(name)s: %(message)s'}},
    'handlers': {
        'console': {'class': 'logging.StreamHandler', 'formatter': 'plain'},
        **({'file': {'class': 'logging.handlers.RotatingFileHandler', 'filename': LOG_FILE, 'maxBytes': 1_000_000,
                     'backupCount': 3, 'encoding': 'utf-8', 'formatter': 'plain'}} if LOG_FILE else {}),
    },
    'loggers': {
        'django.request': {'handlers': _handlers, 'level': 'ERROR'},
        'waitress': {'handlers': _handlers, 'level': 'WARNING'},
    },
}
