"""Photos taken during a site survey (docs/QUOTING.md).

Each upload is decoded, turned upright, scaled down and saved again as a JPEG. That keeps rows
small, and drops whatever else the file carried, such as the GPS position a phone adds."""

from io import BytesIO

from fastapi import Request
from PIL import Image, ImageOps
from sqlalchemy import func, select

from app import audit
from app.deps import Ctx
from app.errors import Conflict, NotFound
from app.models import SiteSurvey, SurveyPhoto
from app.quoting import _check_open, get_survey
from app.uploads import read_upload

MAX_BYTES = 15 * 1024 * 1024
# A JPEG is scaled down while decoding. MPO is a JPEG with a second picture in it, such as a depth
# map or preview, which some phones save; only the first picture is kept.
MAX_PIXELS = {"JPEG": 60_000_000, "MPO": 60_000_000, "PNG": 20_000_000}
BOX = (1600, 1600)
MAX_PHOTOS = 40


async def read_body(request: Request) -> bytes:
    return await read_upload(request, MAX_BYTES, "A photo can be at most 15 MB")


def _jpeg(data: bytes) -> tuple[bytes, int, int]:
    try:
        img = Image.open(BytesIO(data), formats=("JPEG", "PNG"))
        if img.width * img.height > MAX_PIXELS[img.format]:
            raise Conflict("That photo has too many pixels; take a smaller one")
        img.draft("RGB", BOX)
        img.thumbnail(BOX)
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.info.clear()  # a JPEG comment would be saved with it
        out = BytesIO()
        img.save(out, "JPEG", quality=80)
    except Conflict:
        raise
    except Exception as exc:  # Pillow raises many types for a damaged file
        raise Conflict("The photo must be a JPEG or PNG picture") from exc
    return out.getvalue(), img.width, img.height


def get(ctx: Ctx, photo_id: int) -> SurveyPhoto:
    stmt = select(SurveyPhoto).where(SurveyPhoto.id == photo_id)
    photo = ctx.db.execute(ctx.scope.apply(stmt, SurveyPhoto.organization_id)).scalar_one_or_none()
    if photo is None:
        raise NotFound("Photo not found")
    return photo


def _record(ctx: Ctx, photo: SurveyPhoto, action: str, **detail) -> None:
    audit.record(
        ctx.db,
        ctx.user,
        action,
        photo,
        organization_id=photo.organization_id,
        detail={"survey_id": photo.survey_id, "caption": photo.caption, **detail},
    )


def add(ctx: Ctx, survey_id: int, data: bytes) -> SurveyPhoto:
    survey = get_survey(ctx, survey_id)
    # one upload at a time per survey, so the count below holds and it cannot complete meanwhile
    ctx.db.refresh(survey, with_for_update={"of": SiteSurvey})
    _check_open(survey)
    count = select(func.count()).select_from(SurveyPhoto).where(SurveyPhoto.survey_id == survey_id)
    if ctx.db.execute(count).scalar_one() >= MAX_PHOTOS:
        raise Conflict(f"A survey can have at most {MAX_PHOTOS} photos")
    jpeg, width, height = _jpeg(data)
    photo = SurveyPhoto(
        survey_id=survey.id,
        organization_id=survey.organization_id,
        data=jpeg,
        width=width,
        height=height,
        created_by=ctx.user.id if ctx.user else None,
    )
    ctx.db.add(photo)
    ctx.db.flush()
    _record(ctx, photo, "survey.photo_add")
    return photo


def set_caption(ctx: Ctx, photo_id: int, caption: str | None) -> SurveyPhoto:
    photo = get(ctx, photo_id)
    _check_open(get_survey(ctx, photo.survey_id))
    before = photo.caption
    photo.caption = caption
    ctx.db.flush()
    _record(ctx, photo, "survey.photo_update", caption_before=before)
    return photo


def remove(ctx: Ctx, photo_id: int) -> None:
    photo = get(ctx, photo_id)
    _check_open(get_survey(ctx, photo.survey_id))
    _record(ctx, photo, "survey.photo_delete")
    ctx.db.delete(photo)
    ctx.db.flush()
