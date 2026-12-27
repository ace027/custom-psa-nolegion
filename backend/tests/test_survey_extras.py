"""Extra survey answers and photos (docs/QUOTING.md)."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import text

from app import survey_photos
from app.db import new_session, set_org_scope
from tests.test_quoting import ENV, prospect, surveyed, tech  # noqa: F401


def picture(size=(3000, 2000), fmt="JPEG", **kw):
    out = BytesIO()
    Image.new("RGB", size, "teal").save(out, fmt, **kw)
    return out.getvalue()


def upload(client, sid, data=None):
    return client.post(f"/api/v1/surveys/{sid}/photos", content=data or picture())


@pytest.fixture
def open_survey(tech, prospect, company):  # noqa: F811
    return surveyed(tech, prospect, complete=False)


def test_new_answers_are_saved_and_unsent_ones_are_kept(tech, prospect, company):  # noqa: F811
    when = "2027-01-05T15:00:00Z"
    r = tech.post(f"/api/v1/organizations/{prospect}/surveys", json={"scheduled_for": when})
    url = f"/api/v1/surveys/{r.json()['id']}"
    extra = {
        "email_platform": "Google Workspace",
        "printer_count": 3,
        "phone_system": "RingCentral",
        "compliance_needs": "HIPAA",
    }
    got = tech.put(url, json={**ENV, **extra}).json()
    assert {k: got[k] for k in extra} == extra
    assert got["scheduled_for"] == when  # the form never sends the visit date
    got = tech.put(url, json=ENV).json()  # an older page that does not know the new answers
    assert {k: got[k] for k in extra} == extra
    got = tech.put(url, json={**ENV, "printer_count": None}).json()
    assert got["printer_count"] is None and got["phone_system"] == "RingCentral"
    assert tech.put(url, json={**ENV, "printer_count": -1}).status_code == 422


def test_a_photo_is_scaled_turned_upright_and_stripped(tech, open_survey):  # noqa: F811
    exif = Image.Exif()
    exif[0x0112] = 6  # taken with the phone on its side
    exif[0x010F] = "SecretCam"
    r = upload(tech, open_survey, picture(exif=exif, comment=b"secret note"))
    assert r.status_code == 201, r.text
    assert (r.json()["width"], r.json()["height"]) == (1067, 1600)
    got = tech.get(f"/api/v1/survey-photos/{r.json()['id']}")
    assert got.headers["content-type"] == "image/jpeg" and b"SecretCam" not in got.content
    img = Image.open(BytesIO(got.content))
    assert img.size == (1067, 1600) and not img.getexif()
    assert "comment" not in img.info and "icc_profile" not in img.info
    assert upload(tech, open_survey, picture((40, 30), "PNG")).status_code == 201


def test_a_phone_jpeg_with_a_second_picture_keeps_only_the_first(tech, open_survey):  # noqa: F811
    extra = Image.new("RGB", (300, 200), "blue")
    two = picture(fmt="MPO", save_all=True, append_images=[extra])
    assert Image.open(BytesIO(two)).n_frames == 2
    r = upload(tech, open_survey, two)
    assert r.status_code == 201, r.text
    kept = Image.open(BytesIO(tech.get(f"/api/v1/survey-photos/{r.json()['id']}").content))
    assert (kept.format, getattr(kept, "n_frames", 1), kept.size) == ("JPEG", 1, (1600, 1067))


def test_bad_uploads_are_refused(tech, open_survey, monkeypatch):  # noqa: F811
    assert upload(tech, open_survey, b"%PDF-1.4 not a picture").status_code == 409
    assert upload(tech, open_survey, picture((10, 10), "GIF")).status_code == 409
    assert upload(tech, open_survey, picture()[:300]).status_code == 409
    monkeypatch.setattr(survey_photos, "MAX_PIXELS", {"JPEG": 100, "PNG": 100})
    assert "pixels" in upload(tech, open_survey).json()["detail"]
    monkeypatch.setattr(survey_photos, "MAX_BYTES", 50)
    assert upload(tech, open_survey).status_code == 413
    assert tech.get(f"/api/v1/surveys/{open_survey}").json()["photos"] == []


def test_captions_and_removal_until_the_survey_is_completed(
    tech,
    admin,
    open_survey,
    monkeypatch,  # noqa: F811
):
    first, second = (upload(tech, open_survey).json()["id"] for _ in range(2))
    r = tech.patch(f"/api/v1/survey-photos/{first}", json={"caption": "Server closet"})
    assert r.json()["caption"] == "Server closet"
    assert tech.delete(f"/api/v1/survey-photos/{second}").status_code == 204
    assert tech.get(f"/api/v1/survey-photos/{second}").status_code == 404
    tech.put(f"/api/v1/surveys/{open_survey}", json=ENV)  # saving answers keeps the photos
    monkeypatch.setattr(survey_photos, "MAX_PHOTOS", 1)
    assert "at most 1" in upload(tech, open_survey).json()["detail"]
    done = tech.post(f"/api/v1/surveys/{open_survey}/complete").json()
    assert [p["caption"] for p in done["photos"]] == ["Server closet"]
    assert upload(tech, open_survey).status_code == 409
    one = f"/api/v1/survey-photos/{first}"
    assert tech.patch(one, json={"caption": "x"}).status_code == 409
    assert tech.delete(one).status_code == 409
    log = admin.get("/api/v1/audit", params={"action": "survey.photo_delete"}).json()["items"]
    assert log[0]["detail"]["survey_id"] == open_survey


def test_who_can_see_and_change_photos(tech, login, open_survey, make_org):  # noqa: F811
    pid = upload(tech, open_survey).json()["id"]
    reader = login("billing")
    assert reader.get(f"/api/v1/survey-photos/{pid}").status_code == 200
    assert upload(reader, open_survey).status_code == 403
    assert reader.patch(f"/api/v1/survey-photos/{pid}", json={"caption": "x"}).status_code == 403
    assert reader.delete(f"/api/v1/survey-photos/{pid}").status_code == 403
    other = make_org("Beta LLC")["id"]
    db = new_session()
    try:
        for scope, seen in ((str(other), 0), ("all", 1)):
            set_org_scope(db, scope)
            assert db.execute(text("SELECT count(*) FROM survey_photos")).scalar_one() == seen
    finally:
        db.rollback()
        db.close()


def test_the_database_freezes_photos_of_a_completed_survey(tech, open_survey):  # noqa: F811
    upload(tech, open_survey)
    tech.post(f"/api/v1/surveys/{open_survey}/complete")
    for sql in ("UPDATE survey_photos SET caption = 'x'", "DELETE FROM survey_photos"):
        db = new_session()
        try:
            set_org_scope(db, "all")
            with pytest.raises(Exception, match="immutable"):
                db.execute(text(sql))
        finally:
            db.rollback()
            db.close()


def test_uploads_at_the_same_moment_stay_within_the_limit(tech, open_survey, monkeypatch):  # noqa: F811
    monkeypatch.setattr(survey_photos, "MAX_PHOTOS", 2)
    with ThreadPoolExecutor(5) as pool:
        done = list(pool.map(lambda _: upload(tech, open_survey), range(5)))
    assert sorted(r.status_code for r in done) == [201, 201, 409, 409, 409]
