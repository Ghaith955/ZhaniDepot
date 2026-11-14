import logging

from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.http import JsonResponse

from .http import ApiError

log = logging.getLogger('django.request')


class JsonErrorMiddleware:
    """Errors on /api/ come back as {"error": "..."} (what the React app displays)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith('/api/') and response.status_code == 404 and not response.get('Content-Type', '').startswith('application/json'):
            return JsonResponse({'error': 'Not found'}, status=404)
        return response

    def process_exception(self, request, exc):
        if not request.path.startswith('/api/'):
            return None
        if isinstance(exc, ApiError):
            return JsonResponse({'error': str(exc)}, status=exc.status)
        if isinstance(exc, ObjectDoesNotExist):
            return JsonResponse({'error': 'Not found'}, status=404)
        if isinstance(exc, ValidationError):
            msgs = [f'{k}: {", ".join(v)}' for k, v in exc.message_dict.items()] if hasattr(exc, 'error_dict') else exc.messages
            return JsonResponse({'error': '; '.join(msgs)}, status=400)
        log.exception('Unhandled error on %s', request.path)
        return JsonResponse({'error': str(exc)}, status=500)
