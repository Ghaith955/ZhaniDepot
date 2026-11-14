import getpass
import secrets

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = 'Sets the owner username/password in server/.env (development). Also creates SECRET_KEY if missing.'

    def add_arguments(self, parser):
        parser.add_argument('--username', default=None)
        parser.add_argument('--password', default=None, help='non-interactive use only')

    def handle(self, *args, **opts):
        username = opts['username'] or input(f'Username [{settings.OWNER_USERNAME}]: ').strip() or settings.OWNER_USERNAME
        password = opts['password']
        if password is None:
            password = getpass.getpass('Password: ')
            if getpass.getpass('Repeat password: ') != password:
                raise CommandError('Passwords do not match')
        if len(password) < 6:
            raise CommandError('Password must be at least 6 characters')

        env_file = settings.BASE_DIR / '.env'
        lines = env_file.read_text(encoding='utf-8').splitlines() if env_file.exists() else []
        values = {'OWNER_USERNAME': username, 'OWNER_PASSWORD_HASH': make_password(password)}
        if not any(l.startswith('SECRET_KEY=') for l in lines):
            values['SECRET_KEY'] = secrets.token_urlsafe(48)
        lines = [l for l in lines if l.split('=', 1)[0].strip() not in values]
        lines += [f'{k}={v}' for k, v in values.items()]
        env_file.write_text('\n'.join(lines) + '\n', encoding='utf-8')
        self.stdout.write(self.style.SUCCESS(f'Saved to {env_file}. Restart the server to apply.'))
