import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoiceNumberCard, LogoCard, exampleNumber } from "./pages/admin/settings/InvoiceBranding";

function setup(ui: ReactNode, logoId: number | null = null) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: RequestInit = {}) => {
    if (init.method) calls.push({ method: init.method, path, body: init.body });
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    return new Response(JSON.stringify(path.endsWith("numbering") ? { format: "INV-{YYYY}-{NNNN}", next_number: 7, example: "INV-2026-0007" } : { logo_id: logoId }));
  }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("invoice numbers", () => {
  it("previews a format the way the server writes it", () => {
    expect(exampleNumber("INV-{YYYY}-{NNNN}", 42, 2026)).toBe("INV-2026-0042");
    expect(exampleNumber("A{YY}{N}", 42, 2026)).toBe("A2642");
    expect(exampleNumber("inv-{yyyy}-{nnnn}", 42, 2026)).toBe("INV-2026-0042");
  });

  it("saves only what changed", async () => {
    const calls = setup(<InvoiceNumberCard />);
    expect(await screen.findByText("INV-2026-0007")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save invoice numbers" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Format"), { target: { value: "ACME-{NNN}" } });
    expect(screen.getByText("ACME-007")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save invoice numbers" }));
    await waitFor(() => expect(calls[0]?.body).toBe(JSON.stringify({ format: "ACME-{NNN}" })));
  });

  it("asks before skipping ahead, because it cannot be undone", async () => {
    const calls = setup(<InvoiceNumberCard />);
    fireEvent.change(await screen.findByLabelText("Next number"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save invoice numbers" }));
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("Skip ahead to INV-");
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Skip ahead" }));
    await waitFor(() => expect(calls[0]?.body).toBe(JSON.stringify({ format: "INV-{YYYY}-{NNNN}", next_number: 1500 })));
  });
});

describe("logo", () => {
  it("uploads the chosen picture", async () => {
    const calls = setup(<LogoCard />);
    const file = new File(["x"], "logo.png", { type: "image/png" });
    fireEvent.change(await screen.findByTestId("file-input"), { target: { files: [file] } });
    await waitFor(() => expect(calls).toEqual([{ method: "PUT", path: "/api/v1/settings/logo", body: file }]));
  });

  it("asks before removing", async () => {
    const calls = setup(<LogoCard />, 3);
    expect(await screen.findByAltText("Current logo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
    await waitFor(() => expect(calls[0]).toMatchObject({ method: "DELETE", path: "/api/v1/settings/logo" }));
  });
});
