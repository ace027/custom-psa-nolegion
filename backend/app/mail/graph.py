"""Microsoft Graph mail client (application permissions, ONE mailbox).

Deliberately small: httpx + the OAuth2 client-credentials flow. No SDK.
The rest of the app talks to the `MailClient` protocol so tests use a fake.
"""

import base64
import logging
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol
from urllib.parse import quote

import httpx

log = logging.getLogger("psa.mail")


class GraphError(Exception):
    """`str(e)` carries Graph's response text for the server log; `public` is the short
    message safe to store and show to staff (no tenant ids or response bodies)."""

    def __init__(
        self,
        message: str = "",
        status: int | None = None,
        transient: bool = False,
        public: str | None = None,
        access_denied: bool = False,
    ):
        super().__init__(message)
        self.status = status
        self.transient = transient
        # The app may not use this mailbox (missing permission or mailbox scope): never retried.
        self.access_denied = access_denied
        if public is None:
            public = f"Graph error {status}" if status is not None else message
        self.public = public


ACCESS_DENIED_CODES = {
    "ErrorAccessDenied",
    "ErrorSendAsDenied",
    "ErrorInvalidUser",
    "MailboxNotEnabledForRESTAPI",
}


def _error_code(r: httpx.Response) -> str:
    """Graph's error code (e.g. ErrorAccessDenied), or '' if the body has none."""
    try:
        code = r.json()["error"]["code"]
    except Exception:
        return ""
    return code if isinstance(code, str) and re.fullmatch(r"[A-Za-z0-9_.]{1,64}", code) else ""


class UnreadableMessage(Exception):
    """Graph returned a message we cannot make sense of. The text is safe to show to staff."""


def clean_text(value: object) -> str:
    """Text PostgreSQL can store: no NUL characters, no unpaired surrogates. A missing value is
    empty; anything else that is not text raises, so the message is flagged, not misread."""
    if value is None:
        return ""
    if not isinstance(value, str):
        raise TypeError(f"expected text, got {type(value).__name__}")
    return value.replace("\x00", "").encode("utf-8", "replace").decode()


@dataclass
class BusyItem:
    starts_at: datetime  # aware UTC
    ends_at: datetime  # aware UTC
    status: str  # busy | tentative | oof | workingElsewhere


def _utc_naive_iso(value: datetime) -> str:
    if value.tzinfo is not None:
        value = value.astimezone(UTC).replace(tzinfo=None)
    return value.isoformat(timespec="seconds")


def _parse_graph_dt(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def event_payload(ticket_id: int, starts_at: datetime, ends_at: datetime, public_url: str) -> dict:
    return {
        "subject": f"PSA #{ticket_id} appointment",
        "body": {
            "contentType": "text",
            "content": f"{public_url.rstrip('/')}/tickets/{ticket_id}",
        },
        "start": {"dateTime": _utc_naive_iso(starts_at), "timeZone": "UTC"},
        "end": {"dateTime": _utc_naive_iso(ends_at), "timeZone": "UTC"},
        "sensitivity": "private",
        "showAs": "busy",
        "isReminderOn": False,
    }


@dataclass
class InboundMessage:
    id: str
    internet_message_id: str | None
    conversation_id: str | None
    subject: str
    from_email: str | None
    to_emails: list[str]
    body_text: str
    received_at: datetime | None
    headers: dict[str, str] = field(default_factory=dict)  # lower-cased names
    has_attachments: bool = False
    unreadable: str | None = None  # why it could not be parsed; the other fields are best effort


@dataclass
class InboundAttachment:
    id: str
    name: str
    content_type: str | None
    size: int
    content: bytes


class MailClient(Protocol):
    def list_unread(self, top: int = 25) -> list[InboundMessage]: ...
    def get_message(self, message_id: str) -> InboundMessage: ...
    def get_attachments(self, message_id: str, max_bytes: int) -> list[InboundAttachment]: ...
    def mark_read(self, message_id: str) -> None: ...
    def send_mail(
        self,
        to: list[str],
        subject: str,
        body_text: str,
        attachments: list[tuple[str, str, bytes]] | None = None,
        headers: dict[str, str] | None = None,
        *,
        from_mailbox: str | None = None,
    ) -> str | None: ...  # the RFC 5322 Message-ID we gave the mail, when known


def _addr(obj: dict | None) -> str | None:
    address = ((obj or {}).get("emailAddress") or {}).get("address")
    return clean_text(address).strip().lower() or None


def parse_message(raw: dict) -> InboundMessage:
    headers = {
        h["name"].lower(): clean_text(h["value"])
        for h in raw.get("internetMessageHeaders") or []
        if "name" in h and h.get("value") is not None  # empty would read as "automated mail"
    }
    received = raw.get("receivedDateTime")
    return InboundMessage(
        id=raw["id"],
        internet_message_id=raw.get("internetMessageId"),
        conversation_id=raw.get("conversationId"),
        subject=clean_text(raw.get("subject")),
        from_email=_addr(raw.get("from")) or _addr(raw.get("sender")),
        to_emails=[a for a in (_addr(r) for r in raw.get("toRecipients") or []) if a],
        body_text=clean_text((raw.get("body") or {}).get("content")),
        received_at=datetime.fromisoformat(received.replace("Z", "+00:00")) if received else None,
        headers=headers,
        has_attachments=bool(raw.get("hasAttachments")),
    )


def _parse_or_flag(raw: dict) -> InboundMessage:
    """One malformed message must not hide the rest of the inbox, so it is flagged, not raised."""
    try:
        return parse_message(raw)
    except Exception as e:
        log.warning("could not parse message %s", raw.get("id"), exc_info=True)

        def best_effort(read, field):
            try:
                return read(raw.get(field))
            except Exception:
                return None

        return InboundMessage(
            id=raw["id"],
            internet_message_id=None,
            conversation_id=None,
            subject=best_effort(clean_text, "subject") or "",
            from_email=best_effort(_addr, "from"),
            to_emails=[],
            body_text="",
            received_at=None,
            unreadable=f"The email could not be read ({type(e).__name__})",
        )


MESSAGE_FIELDS = (
    "id,internetMessageId,conversationId,subject,from,sender,toRecipients,body,"
    "receivedDateTime,hasAttachments,internetMessageHeaders"
)
TEXT_BODY = {"Prefer": 'outlook.body-content-type="text"'}


class GraphClient:
    def __init__(
        self,
        tenant_id: str,
        client_id: str,
        client_secret: str,
        mailbox: str,
        http: httpx.Client | None = None,
        base_url: str = "https://graph.microsoft.com/v1.0",
        login_url: str = "https://login.microsoftonline.com",
    ):
        self.tenant_id, self.client_id, self.client_secret = tenant_id, client_id, client_secret
        self.mailbox = mailbox
        self.base_url, self.login_url = base_url.rstrip("/"), login_url.rstrip("/")
        self.http = http or httpx.Client(timeout=30)
        self._resource = self.base_url.split("/v", 1)[0]  # e.g. https://graph.microsoft.com
        self._token: str | None = None
        self._token_expires = 0.0

    def _auth(self) -> dict[str, str]:
        if not self._token or time.time() > self._token_expires - 60:
            r = self.http.post(
                f"{self.login_url}/{self.tenant_id}/oauth2/v2.0/token",
                data={
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "scope": f"{self._resource}/.default",
                    "grant_type": "client_credentials",
                },
            )
            if r.status_code != 200:
                raise GraphError(
                    f"token request failed: {r.status_code} {r.text[:300]}",
                    public=f"Graph sign-in failed ({r.status_code})",
                )
            body = r.json()
            self._token = body["access_token"]
            self._token_expires = time.time() + int(body.get("expires_in", 3600))
        return {"Authorization": f"Bearer {self._token}"}

    def _request_user(self, user: str, method: str, path: str, **kw) -> httpx.Response:
        headers = {**self._auth(), **kw.pop("headers", {})}
        # Encode the mailbox so an address with / ? # % cannot change the Graph path.
        url = f"{self.base_url}/users/{quote(user, safe='@')}{path}"
        try:
            r = self.http.request(method, url, headers=headers, **kw)
        except httpx.TransportError as e:
            raise GraphError(
                f"{method} {path} -> network error: {e}",
                None,
                True,
                public="Graph unreachable (network error)",
            ) from e
        if r.status_code >= 400:
            code = _error_code(r)
            raise GraphError(
                f"{method} {path} -> {r.status_code}: {r.text[:300]}",
                r.status_code,
                r.status_code == 429 or r.status_code >= 500,
                public=f"Graph error {r.status_code}" + (f" ({code})" if code else ""),
                access_denied=r.status_code == 403 or code in ACCESS_DENIED_CODES,
            )
        return r

    def _request(self, method: str, path: str, **kw) -> httpx.Response:
        return self._request_user(self.mailbox, method, path, **kw)

    def create_event(self, user: str, event: dict, transaction_id: str) -> str:
        r = self._request_user(
            user, "POST", "/events", json={**event, "transactionId": transaction_id}
        )
        return r.json()["id"]

    def update_event(self, user: str, event_id: str, event: dict) -> None:
        self._request_user(user, "PATCH", f"/events/{event_id}", json=event)

    def delete_event(self, user: str, event_id: str) -> None:
        try:
            self._request_user(user, "DELETE", f"/events/{event_id}")
        except GraphError as e:
            if e.status != 404:
                raise

    def get_schedule(
        self,
        caller: str,
        schedules: list[str],
        start: datetime,
        end: datetime,
        interval_minutes: int = 15,
    ) -> dict[str, list[BusyItem]]:
        r = self._request_user(
            caller,
            "POST",
            "/calendar/getSchedule",
            json={
                "schedules": schedules,
                "startTime": {"dateTime": _utc_naive_iso(start), "timeZone": "UTC"},
                "endTime": {"dateTime": _utc_naive_iso(end), "timeZone": "UTC"},
                "availabilityViewInterval": interval_minutes,
            },
            headers={"Prefer": 'outlook.timezone="UTC"'},
        )
        out: dict[str, list[BusyItem]] = {}
        for entry in r.json().get("value", []):
            key = (entry.get("scheduleId") or "").lower()
            if entry.get("error"):
                log.warning("getSchedule error for %s: %s", key, entry["error"])
                # Leave errored schedules out: the caller keeps the old blocks and records
                # the failure instead of treating it as "no busy time".
                continue
            items = []
            for it in entry.get("scheduleItems") or []:
                status = it.get("status") or "busy"
                if status == "free":
                    continue
                items.append(
                    BusyItem(
                        _parse_graph_dt(it["start"]["dateTime"]),
                        _parse_graph_dt(it["end"]["dateTime"]),
                        status,
                    )
                )
            out[key] = items
        return out

    def list_unread(self, top: int = 25) -> list[InboundMessage]:
        r = self._request(
            "GET",
            "/mailFolders/inbox/messages",
            params={
                "$filter": "isRead eq false",
                "$top": str(top),
                "$select": MESSAGE_FIELDS,
            },
            headers=TEXT_BODY,
        )
        messages = [_parse_or_flag(m) for m in r.json().get("value", []) if m.get("id")]
        return sorted(messages, key=lambda m: m.received_at or datetime.min.replace(tzinfo=UTC))

    def get_message(self, message_id: str) -> InboundMessage:
        r = self._request(
            "GET",
            f"/messages/{quote(message_id, safe='')}",
            params={"$select": MESSAGE_FIELDS},
            headers=TEXT_BODY,
        )
        return _parse_or_flag(r.json())

    def get_attachments(self, message_id: str, max_bytes: int) -> list[InboundAttachment]:
        r = self._request("GET", f"/messages/{message_id}/attachments")
        out = []
        for a in r.json().get("value", []):
            if a.get("@odata.type") != "#microsoft.graph.fileAttachment":
                continue  # item/reference attachments are not stored
            size = int(a.get("size") or 0)
            if size > max_bytes:
                log.warning("skipping oversized attachment %s (%s bytes)", a.get("name"), size)
                continue
            if a.get("contentBytes"):
                content = base64.b64decode(a["contentBytes"])
            else:
                content = self._request(
                    "GET", f"/messages/{message_id}/attachments/{a['id']}/$value"
                ).content
            out.append(
                InboundAttachment(
                    a["id"],
                    clean_text(a.get("name")) or "attachment",
                    a.get("contentType"),
                    len(content),
                    content,
                )
            )
        return out

    def mark_read(self, message_id: str) -> None:
        self._request("PATCH", f"/messages/{message_id}", json={"isRead": True})

    def send_mail(
        self,
        to: list[str],
        subject: str,
        body_text: str,
        attachments: list[tuple[str, str, bytes]] | None = None,
        headers: dict[str, str] | None = None,
        *,
        from_mailbox: str | None = None,
    ) -> str | None:
        """Returns the Message-ID the mail went out with (None when sent from another mailbox).

        from_mailbox: send as that mailbox with /sendMail (needs only Mail.Send). Graph then gives
        no Message-ID, so replies to such mail are not matched to a thread (billing notices only).

        Why draft + send instead of /sendMail: /sendMail answers 202 with no id, and a customer's
        reply carries our Message-ID in In-Reply-To/References. Graph lets us set
        internetMessageId only when creating a message, so we create the draft with our own id
        (stored by the caller for thread matching) and then send it.
        attachments: (filename, content_type, bytes). Graph inline limit is ~3 MB per file.
        headers: Graph only accepts custom headers whose names start with "x-"."""
        message_id = f"<{uuid.uuid4().hex}@{self.mailbox.rsplit('@', 1)[-1]}>"
        other = (
            from_mailbox if from_mailbox and from_mailbox.lower() != self.mailbox.lower() else None
        )
        message: dict = {
            **({} if other else {"internetMessageId": message_id}),
            "subject": subject,
            "body": {"contentType": "Text", "content": body_text},
            "toRecipients": [{"emailAddress": {"address": a}} for a in to],
        }
        if headers:
            bad = [k for k in headers if not k.lower().startswith("x-")]
            if bad:
                raise GraphError(f"Graph only allows x- headers, not {bad[0]}")
            message["internetMessageHeaders"] = [
                {"name": k, "value": v} for k, v in headers.items()
            ]
        if attachments:
            message["attachments"] = [
                {
                    "@odata.type": "#microsoft.graph.fileAttachment",
                    "name": name,
                    "contentType": content_type,
                    "contentBytes": base64.b64encode(data).decode(),
                }
                for name, content_type, data in attachments
            ]
        if other:
            self._request_user(
                other, "POST", "/sendMail", json={"message": message, "saveToSentItems": True}
            )
            return None
        draft = self._request("POST", "/messages", json=message).json()
        self._request("POST", f"/messages/{quote(draft['id'], safe='')}/send")
        return message_id
