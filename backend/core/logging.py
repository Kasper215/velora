import contextvars


request_id_context = contextvars.ContextVar("velora_request_id", default="-")


class RequestIdFilter:
    def filter(self, record):
        record.request_id = request_id_context.get()
        return True
