import logging
import re
import uuid

from .logging import request_id_context

logger = logging.getLogger("core.requests")
REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


class RequestIdLoggingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        candidate = request.headers.get("X-Request-ID", "")
        request_id = candidate if REQUEST_ID_PATTERN.fullmatch(candidate) else uuid.uuid4().hex
        request_id = request_id[:64]
        request_id_context.set(request_id)
        request.request_id = request_id
        try:
            response = self.get_response(request)
            response["X-Request-ID"] = request_id
            if response.status_code >= 500:
                route = getattr(getattr(request, "resolver_match", None), "route", "unresolved")
                logger.error("Request failed status=%s method=%s route=%s", response.status_code, request.method, route)
            return response
        finally:
            request_id_context.set("-")
