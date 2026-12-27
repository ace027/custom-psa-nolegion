"""Request size limits: give up on a body that is too big instead of reading it into memory."""

from fastapi import HTTPException, Request

MAX_BODY = 16 * 1024 * 1024  # any request; a route that takes files sets a lower limit of its own


def max_body() -> int:
    """At least MAX_BODY, and enough for a portal attachment if those are allowed to be larger."""
    from app.portal_files import max_body_bytes

    return max(MAX_BODY, max_body_bytes())


def _declared(headers) -> int:
    value = headers.get(b"content-length", b"")
    return int(value) if value.isdigit() else 0


async def read_upload(request: Request, limit: int, message: str) -> bytes:
    """The raw body, refused (413) by its Content-Length, or while reading when there is none."""
    if _declared(dict(request.scope["headers"])) > limit:
        raise HTTPException(413, message)
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > limit:
            raise HTTPException(413, message)
    return bytes(body)


class BodyLimitMiddleware:
    """The same for every route. FastAPI reads a JSON body before it checks who is asking, so
    without this anyone could make the server hold a body of any size."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        limit, received = max_body(), 0
        too_big = _declared(dict(scope["headers"])) > limit

        async def limited():
            nonlocal received
            if too_big:
                raise HTTPException(413, "That request is too large")
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise HTTPException(413, "That request is too large")
            return message

        await self.app(scope, limited, send)
