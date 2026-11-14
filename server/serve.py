"""Production entry point: applies database migrations, then serves the app with waitress.

    python serve.py [port]

Used by the all-in-one folder's launcher; in development use  python manage.py runserver 5000.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'depot.settings')


def run(port=5000, on_ready=None):
    import django
    django.setup()
    from django.core.management import call_command
    call_command('migrate', interactive=False, verbosity=0)   # creates/updates the database

    from waitress import create_server
    from depot.wsgi import application
    server = create_server(application, host='127.0.0.1', port=int(port), threads=8)
    if on_ready:
        on_ready()
    try:
        server.run()
    except KeyboardInterrupt:
        pass
    finally:
        server.close()


if __name__ == '__main__':
    run(int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get('PORT', 5000)))
