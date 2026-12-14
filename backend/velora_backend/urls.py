from django.contrib import admin
from django.conf import settings
from django.conf.urls.static import static
from django.http import FileResponse, Http404
from django.urls import include, path, re_path
from django.views.static import serve


def frontend(request):
    index = settings.FRONTEND_DIR / "index.html"
    if not index.exists():
        raise Http404("Frontend files were not found.")
    return FileResponse(index.open("rb"), content_type="text/html; charset=utf-8")


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("core.urls")),
    path("", frontend),
]

if settings.DEBUG:
    urlpatterns += [
        re_path(r"^(?P<path>(?:styles|scripts|assets)/.*|styles\.css)$", serve, {"document_root": settings.FRONTEND_DIR}),
    ]
if settings.MEDIA_STORAGE == "filesystem":
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
