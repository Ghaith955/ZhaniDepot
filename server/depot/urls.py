from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import include, path, re_path
from django.views.static import serve

urlpatterns = [
    path('api/', include('api.urls')),
]

# Packaged version: the built React app is served by Django too (one address, no Vite).
if settings.FRONTEND_DIR:
    root = Path(settings.FRONTEND_DIR)

    def frontend(request, file_path=''):
        target = (root / file_path).resolve()
        if file_path and target.is_file() and root.resolve() in target.parents:
            return serve(request, file_path, document_root=root)
        if file_path.startswith('assets/'):
            raise Http404('Missing file')
        index = root / 'index.html'
        if not index.is_file():
            raise Http404('Frontend not built')
        return FileResponse(open(index, 'rb'), content_type='text/html')   # React router handles the path

    urlpatterns += [re_path(r'^(?!api/)(?P<file_path>.*)$', frontend)]
