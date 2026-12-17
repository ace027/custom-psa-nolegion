from pydantic import BaseModel


class SearchHit(BaseModel):
    kind: str  # ticket | organization | contact | asset
    id: int
    title: str
    subtitle: str | None
    organization_id: int | None
    status: str | None = None  # tickets: raw status key
    client_name: str | None = None  # tickets, contacts, devices
    assignee_name: str | None = None  # tickets; null when unassigned
    detail: str | None = None  # devices: type


class SearchOut(BaseModel):
    q: str
    hits: list[SearchHit]
    capped: dict[str, bool] = {}  # kind -> true when PER_KIND rows came back (there may be more)
