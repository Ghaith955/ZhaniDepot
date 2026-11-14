"""Small JSON-API helpers: request parsing, errors, owner authentication."""
import json
from decimal import Decimal, InvalidOperation
from functools import wraps

from django.conf import settings
from django.core import signing
from django.http import JsonResponse, HttpResponse

TOKEN_SALT = 'owner-login'


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def ok(data, status=200):
    return JsonResponse(data, status=status, safe=False)


def no_content():
    return HttpResponse(status=204)


def body(request):
    if not request.body:
        return {}
    try:
        data = json.loads(request.body)
    except ValueError:
        raise ApiError('Invalid JSON')
    if not isinstance(data, dict):
        raise ApiError('Invalid JSON')
    return data


def dec(value, field='value', minimum=None):
    """Number from the request -> Decimal (3 decimals)."""
    try:
        d = Decimal(str(value if value not in (None, '') else 0))
    except (InvalidOperation, ValueError):
        raise ApiError(f'Invalid {field}')
    if not d.is_finite() or (minimum is not None and d < minimum):
        raise ApiError(f'Invalid {field}')
    return d.quantize(Decimal('0.001'))


def integer(value, field='value', minimum=None):
    try:
        i = int(value)
    except (TypeError, ValueError):
        raise ApiError(f'Invalid {field}')
    if minimum is not None and i < minimum:
        raise ApiError(f'Invalid {field}')
    return i


def make_token():
    return signing.dumps({'owner': True}, salt=TOKEN_SALT)


def owner_required(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        header = request.headers.get('Authorization', '')
        token = header[7:] if header.startswith('Bearer ') else ''
        if not token:
            return JsonResponse({'error': 'Not logged in'}, status=401)
        try:
            signing.loads(token, salt=TOKEN_SALT, max_age=settings.TOKEN_MAX_AGE)
        except signing.BadSignature:      # also covers expired tokens
            return JsonResponse({'error': 'Session expired'}, status=401)
        return view(request, *args, **kwargs)
    return wrapper


def methods(**handlers):
    """Route one URL to a handler per HTTP method: methods(GET=list_fn, POST=create_fn)."""
    def view(request, *args, **kwargs):
        handler = handlers.get(request.method)
        if not handler:
            return JsonResponse({'error': 'Method not allowed'}, status=405)
        return handler(request, *args, **kwargs)
    return view
