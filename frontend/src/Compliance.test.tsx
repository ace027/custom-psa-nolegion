import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const me = (more: string[] = []) => ({ id: 1, email: "u@example.com", display_name: "Una", role: "tech", permissions: ["org:read", ...more] });
const control = (over = {}) => ({ control: "3.5.3", family: "Identification and authentication", text: "Multifactor authentication is used", status: null, owner: "", note: "", evidence: "", answered_by: null, answered_at: null, hints: [], ...over });
const body = {
  source_url: "https://csrc.nist.gov/pubs/sp/800/171/r2/upd1/final", devices: 4, measured_at: "2026-12-27T15:00:00Z", out_of_date: false, total: 110,
  counts: { met: 1, partly: 0, not_met: 0, not_applicable: 0, not_assessed: 109 },
  controls: [
    control(),
    control({ control: "3.13.16", family: "System and communications protection", text: "Stored CUI is kept confidential", status: "met", evidence: "BitLocker policy", answered_by: "Una", answered_at: "2026-12-26T15:00:00Z", hints: [{ check: "encryption", label: "Drive not protected by BitLocker", problems: null, accepted: 0, not_measured: null }, { check: "firewall", label: "Firewall off", problems: 2, accepted: 0, not_measured: 1 }] }),
  ],
};
function go(user: object, path = "/security/assessment?org=3") {
  const all: Record<string, unknown> = { "/api/v1/auth/me": user, "/api/v1/security/assessment?organization_id=3": body, "/api/v1/security/assessment/3.5.3": {} };
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url in all ? new Response(JSON.stringify(all[url])) : new Response("{}", { status: 404 }))));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
afterEach(() => vi.unstubAllGlobals());

describe("NIST self-assessment", () => {
  it("shows answers and hints, and never an unmeasured check as zero", async () => {
    go(me());
    const row = (await screen.findByText("3.13.16")).closest("tr")!;
    expect(within(row).getByText("Met")).toBeInTheDocument();
    expect(within(row).getByText("Drive not protected by BitLocker: not measured")).toBeInTheDocument();
    expect(within(row).getByText("Firewall off: 2 (1 not measured)")).toBeInTheDocument();
    expect(screen.getByText(/not a certification, and it gives no official score/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Answer 3.5.3" })).toBeNull();
  });

  it("asks for evidence before saving met", async () => {
    go(me(["risk:accept"]));
    fireEvent.click(await screen.findByRole("button", { name: "Answer 3.5.3" }));
    const form = screen.getByRole("region", { name: "Answer 3.5.3" });
    fireEvent.change(within(form).getByLabelText(/^Answer/), { target: { value: "met" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(within(form).getByText("Say what shows that this is met.")).toBeInTheDocument();
    const puts = () => vi.mocked(fetch).mock.calls.filter(([, i]) => i?.method === "PUT");
    expect(puts()).toHaveLength(0);
    fireEvent.change(within(form).getByLabelText(/Evidence/), { target: { value: "MFA policy" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(JSON.parse(puts()[0][1]!.body as string)).toEqual({ organization_id: 3, status: "met", owner: "", evidence: "MFA policy", note: "" });
  });

  it("filters to what is not assessed", async () => {
    go(me(), "/security/assessment?org=3&status=not_assessed");
    expect(await screen.findByText("3.5.3")).toBeInTheDocument();
    expect(screen.queryByText("3.13.16")).toBeNull();
  });
});
