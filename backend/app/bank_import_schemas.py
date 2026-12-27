"""API shapes for recording payments from a bank CSV."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas import PaymentMethod

Match = Literal["invoice_number", "name_and_amount", "amount", "name", "none"]


MAX_CENTS = 1_000_000_000_00


class BankCsvIn(BaseModel):
    csv_text: str = Field(min_length=1, max_length=2_000_000)


class BankDepositOut(BaseModel):
    line: int  # line in the file
    received_on: date
    amount_cents: int
    method: PaymentMethod
    reference: str
    description: str
    match: Match
    organization_id: int | None
    invoice_id: int | None
    already_recorded: bool  # the same deposit was imported before
    similar_payment: str | None  # a payment of this amount within a few days, described
    same_recorded: int  # send back unchanged; lets the import notice a payment recorded since


class BankSkippedOut(BaseModel):
    line: int
    reason: str


class BankInvoiceOut(BaseModel):
    id: int
    number: str
    organization_id: int
    due_date: date
    balance_cents: int


class BankClientOut(BaseModel):
    id: int
    name: str


class BankPreviewOut(BaseModel):
    deposits: list[BankDepositOut]
    skipped: list[BankSkippedOut]  # rows that could not be read, with the reason
    withdrawals: int  # money going out is ignored
    clients: list[BankClientOut]
    invoices: list[BankInvoiceOut]  # open invoices, oldest due first


class BankRowIn(BaseModel):
    organization_id: int
    amount_cents: int = Field(gt=0, le=MAX_CENTS)
    received_on: date
    method: PaymentMethod
    reference: str = Field(max_length=200)
    description: str = Field(default="", max_length=2000)
    apply_to: Literal["invoice", "oldest", "credit"]
    invoice_id: int | None = None
    same_recorded: int = Field(ge=0)

    @model_validator(mode="after")
    def _invoice_named(self):
        if (self.apply_to == "invoice") != (self.invoice_id is not None):
            raise ValueError("Give invoice_id exactly when apply_to is 'invoice'")
        return self


class BankImportIn(BaseModel):
    rows: list[BankRowIn] = Field(min_length=1, max_length=1000)


class BankImportOut(BaseModel):
    payment_ids: list[int]
    total_cents: int
    applied_cents: int
