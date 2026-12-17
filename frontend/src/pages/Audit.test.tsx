import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Audit from "./Audit";

const ENTRY = {
  id: 1, occurred_at: "2026-01-02T10:00:00Z", actor_type: "user", actor_id: 7, action: "contact.update", entity_type: "contact", entity_id: 3,
  organization_id: null, before: { phone: "1" }, after: { phone: "2" }, detail: null, actor_name: "Ann", organization_name: null,
  summary: "Ann changed contact Bob", changes: [{ field: "phone", label: "Phone", before: "1", after: "2" }],
};

function setup(typesFail = false, extra: object[] = []) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn((raw: string) => {
    urls.push(raw);
    const path = raw.split("?")[0];
    if (path === "/api/v1/audit/entity-types" && typesFail) return Promise.resolve(new Response(JSON.stringify({ detail: "types broke" }), { status: 500 }));
    const body = path === "/api/v1/audit" ? { items: [ENTRY, { ...ENTRY, id: 2, action: "auth.login", summary: "Ann signed in", changes: [] }, ...extra], total: 2 + extra.length, limit: 50, offset: 0 }
      : path === "/api/v1/users" ? [{ id: 7, display_name: "Ann" }]
      : path === "/api/v1/audit/entity-types" ? [{ value: "contact", label: "Contact" }] : [];
    return Promise.resolve(new Response(JSON.stringify(body)));
  }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><Audit /></MemoryRouter></QueryClientProvider>);
  return urls;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Audit page", () => {
  it("shows the sentence and change, raw JSON only after Show raw", async () => {
    setup();
    expect(await screen.findByText("updated a contact")).toBeTruthy();
    expect(screen.getByText("signed in")).toBeTruthy();
    expect(screen.queryByText("Phone: 1 → 2")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1 change" }));
    expect(screen.getByText("Phone: 1 → 2")).toBeTruthy();
    expect(screen.queryByText(/"before"/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /Raw data for/ })[0]);
    expect(screen.getByText(/"before"/)).toBeTruthy();
  });

  it("sends actor_id and date_from when filters change", async () => {
    const urls = setup();
    await screen.findByText("updated a contact");
    await screen.findByRole("option", { name: "Ann" });
    fireEvent.change(screen.getByLabelText("Person"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });
    await waitFor(() => expect(urls.some((u) => u.includes("actor_id=7") && u.includes("date_from=2026-01-01"))).toBe(true));
  });

  it("renders entity type labels and sends the value as entity_type", async () => {
    const urls = setup();
    await screen.findByText("updated a contact");
    await screen.findByRole("option", { name: "Contact" });
    fireEvent.change(screen.getByLabelText("Record type"), { target: { value: "contact" } });
    await waitFor(() => expect(urls.some((u) => u.includes("entity_type=contact"))).toBe(true));
  });

  it("keeps only Any and shows the error when entity types fail", async () => {
    setup(true);
    expect(await screen.findByText("types broke")).toBeTruthy();
    expect(screen.getByLabelText("Record type").querySelectorAll("option")).toHaveLength(1);
  });

  it("falls back to the server sentence for an unknown action, minus the person", async () => {
    setup(false, [{ ...ENTRY, id: 3, action: "widget.frobnicate", summary: "Ann frobnicated widget #4", changes: [] }]);
    expect(await screen.findByText("frobnicated widget #4")).toBeTruthy();
  });

  it("lists only non-empty fields on a create entry", async () => {
    const created = (id: number, changes: object[]) => ({ ...ENTRY, id, action: "vendor.create", summary: "Ann created vendor", before: null, changes });
    setup(false, [
      created(3, [{ field: "name", label: "name", before: "(empty)", after: "Acme" }, { field: "phone", label: "phone", before: "(empty)", after: "(empty)" }]),
      created(4, [{ field: "phone", label: "phone", before: "(empty)", after: "(empty)" }]),
    ]);
    expect(await screen.findByText("Created with: name: Acme")).toBeTruthy();
    expect(screen.queryByText(/Created with: .*phone/)).toBeNull();
    expect(screen.getAllByText("added a vendor")).toHaveLength(2);
    expect(screen.getAllByText(/^Created with:/)).toHaveLength(1);
  });

  it("shows Reset filters only when a filter is set, and the Action select lists known codes", async () => {
    setup();
    await screen.findByText("updated a contact");
    expect(screen.queryByRole("button", { name: "Reset filters" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "auth.login" } });
    fireEvent.click(await screen.findByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reset filters" })).toBeNull());
    expect(screen.getByRole("option", { name: "Signed in" })).toBeTruthy();
  });
});
