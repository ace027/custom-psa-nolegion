import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import HuduArticlesCard from "./pages/HuduArticlesCard";

function card(body: unknown, { isAdmin = false, status = 200, pending = false, org = false } = {}) {
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    expect(url).toBe(org ? "/api/v1/organizations/7/hudu-articles" : "/api/v1/tickets/3/hudu-articles");
    return pending ? new Promise(() => {}) : Promise.resolve(new Response(JSON.stringify(body), { status }));
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemoryRouter>{org ? <HuduArticlesCard organizationId={7} isAdmin={isAdmin} /> : <HuduArticlesCard ticketId={3} isAdmin={isAdmin} />}</MemoryRouter></QueryClientProvider>);
}
const ok = (articles: unknown[]) => ({ configured: true, articles, error: null });
afterEach(() => vi.unstubAllGlobals());

describe("Hudu articles card", () => {
  it("shows a placeholder while loading", () => {
    card(null, { pending: true });
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.getByText("Loading…")).toHaveClass("sr-only");
  });

  it("lists articles as new-tab links with scope badges and dates", async () => {
    card(ok([
      { id: "1", title: "Printer offline", url: "https://hudu.example.com/a/1", updated_at: "2026-10-01T12:00:00Z", scope: "client" },
      { id: "2", title: "VPN checklist", url: "https://hudu.example.com/a/2", updated_at: null, scope: "global" },
    ]));
    const link = await screen.findByRole("link", { name: "Printer offline" });
    expect(link).toHaveAttribute("href", "https://hudu.example.com/a/1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("Client")).toBeInTheDocument();
    expect(screen.getByText("Global")).toBeInTheDocument();
    expect(screen.getAllByText(/^Updated /)).toHaveLength(1);
    expect(screen.getByText(/^Updated /)).toHaveTextContent("Updated Thu 1 Oct 2026");
  });

  it("shows the empty state with a Hudu search link", async () => {
    card({ ...ok([]), hudu_url: "https://hudu.example.com/search?q=Acme" });
    const link = await screen.findByRole("link", { name: "Search Hudu ↗" });
    expect(link).toHaveAttribute("href", "https://hudu.example.com/search?q=Acme");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/No related articles\./)).toBeInTheDocument();
  });

  it("client variant fetches the client endpoint and offers Open in Hudu", async () => {
    card({ ...ok([{ id: "1", title: "Network map", url: "https://hudu.example.com/a/1", updated_at: null, scope: "client" }]), hudu_url: "https://hudu.example.com/c/7" }, { org: true });
    expect(await screen.findByRole("link", { name: "Network map" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open in Hudu ↗" })).toHaveAttribute("href", "https://hudu.example.com/c/7");
  });

  it("shows a Hudu error", async () => {
    card({ configured: true, articles: [], error: "Hudu request failed: ReadTimeout" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Hudu request failed: ReadTimeout");
    expect(screen.queryByText(/No related articles/)).not.toBeInTheDocument();
  });

  it("shows a request error", async () => {
    card({ detail: "Ticket not found" }, { status: 404 });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("not configured: links to Integrations for admins", async () => {
    card({ configured: false, articles: [], error: null }, { isAdmin: true });
    expect(await screen.findByRole("link", { name: /Connect Hudu on the Integrations page/ })).toHaveAttribute("href", "/admin/integrations");
  });

  it("not configured: techs see no card at all", async () => {
    card({ configured: false, articles: [], error: null });
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(screen.queryByText("Hudu articles")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
