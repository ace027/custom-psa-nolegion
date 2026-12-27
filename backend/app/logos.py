"""The company logo printed on invoices and credit memos.

An upload is decoded and saved again as a PNG of sensible size, so only a real picture is kept and
nothing hidden in the file is: no location, comments or color profile. Logos are never changed or
deleted: a finalized invoice points at the one it was issued with."""

from io import BytesIO

from fastapi import HTTPException, Request
from PIL import Image, ImageOps

from app import audit
from app import repositories as repo
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import CompanyLogo

MAX_BYTES = 2 * 1024 * 1024
MAX_PIXELS = 20_000_000  # refused before decoding, so a tiny file cannot fill the memory
BOX = (1200, 480)  # stored size limit: 300 dpi at the largest size it is printed


async def read_upload(request: Request) -> bytes:
    """The request body, refused as soon as it is known to be over the limit."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_BYTES:
        raise HTTPException(413, "The logo can be at most 2 MB")
    body = bytearray()
    async for chunk in request.stream():  # chunked bodies may omit Content-Length
        body += chunk
        if len(body) > MAX_BYTES:
            raise HTTPException(413, "The logo can be at most 2 MB")
    return bytes(body)


def _normalise(data: bytes) -> Image.Image:
    if not data:
        raise Conflict("The file is empty")
    try:
        img = Image.open(BytesIO(data), formats=("PNG", "JPEG"))
        if img.width * img.height > MAX_PIXELS:
            raise Conflict("That picture is too large; use one under 20 megapixels")
        img = ImageOps.exif_transpose(img).convert("RGBA")  # a phone photo the right way up
    except Conflict:
        raise
    except Exception as exc:  # Pillow raises many types for a damaged file
        raise Conflict("The logo must be a PNG or JPEG picture") from exc
    img.thumbnail(BOX)
    img.info.clear()  # the color profile would be saved with it
    return img


def save(ctx: Ctx, data: bytes) -> CompanyLogo:
    img = _normalise(data)
    out = BytesIO()
    img.save(out, "PNG", optimize=True)
    logo = CompanyLogo(
        data=out.getvalue(), width=img.width, height=img.height, created_by=ctx.user.id
    )
    ctx.db.add(logo)
    ctx.db.flush()
    _point_to(ctx, logo.id)
    return logo


def remove(ctx: Ctx) -> None:
    """New invoices have no logo; those already finalized keep theirs."""
    _point_to(ctx, None)


def _point_to(ctx: Ctx, logo_id: int | None) -> None:
    settings = repo.get_settings_row(ctx.db)
    before = {"logo_id": settings.logo_id}
    settings.logo_id = logo_id
    ctx.db.flush()
    ctx.db.refresh(settings)
    audit.record(
        ctx.db, ctx.user, "settings.logo", settings, before=before, after={"logo_id": logo_id}
    )


def current(ctx: Ctx) -> CompanyLogo:
    logo = repo.get_settings_row(ctx.db).logo
    if logo is None:
        raise NotFound("No logo has been added")
    return logo
