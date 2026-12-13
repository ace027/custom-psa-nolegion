import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigationType, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Search from "./pages/Search";

const nav: string[] = [];
function Spy() {
  const l = useLocation();
  const t = useNavigationType();
  nav.push(`${t} ${l.search}`);
  return null;
}

const hits = [
  { kind: "ticket", id: 1, title: "#10001 Printer jam", subtitle: "open", organization_id: 5, status: "open", client_name: "Contoso", assignee_name: "Ann Tech" },
  { kind: "ticket", id: 2, title: "#10002 Printer toner", subtitle: "waiting on customer", organization_id: 5, status: "waiting_on_customer", client_name: "Contoso", assignee_name: null },
  { kind: "ticket", id: 3, title: "#10003 Old jam", subtitle: "resolved", organization_id: 5, status: "resolved", client_name: "Contoso", assignee_name: null },
  { kind: "contact", id: 9, title: "Pat Printer", subtitle: "pat@contoso.com", organization_id: 5, client_name: "Contoso" },
];

function setup(capped: Record<string, boolean>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith("/api/v1/search?q=pri") ? new Response(JSON.stringify({ q: "pri", hits, capped })) : new Response("{}", { status: 404 }),
      ),
    ),
  );
  nav.length = 0;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/search?q=pri"]}>
        <Search />
        <Spy />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Search page", () => {
  it("shows counts, client and assignee lines, badges and no cap note", async () => {
    setup({ ticket: false });
    expect(await screen.findByText("Tickets (3)")).toBeInTheDocument();
    expect(screen.getByText("Contacts (1)")).toBeInTheDocument();
    expect(screen.getByText("#10001 Printer jam")).toBeInTheDocument();
    expect(screen.getByText("Contoso · Ann Tech")).toBeInTheDocument();
    expect(screen.getByText("Waiting on customer")).toBeInTheDocument();
    expect(screen.getByText("Contoso · pat@contoso.com")).toBeInTheDocument();
    expect(screen.queryByText(/Showing the first/)).toBeNull();
  });

  it("shows a resolved ticket in the shared success tone", async () => {
    setup({});
    expect(await screen.findByText("Resolved")).toHaveClass("bg-green-100");
  });

  it("notes the cap on a capped group", async () => {
    setup({ ticket: true });
    expect(await screen.findByText(/Showing the first 3/)).toBeInTheDocument();
  });

  it("replaces history while typing and pushes once after a pause", async () => {
    setup({});
    await screen.findByText("Tickets (3)");
    nav.length = 0;
    vi.useFakeTimers();
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "prin" } });
    fireEvent.change(input, { target: { value: "print" } });
    expect(nav.every((n) => n.startsWith("REPLACE"))).toBe(true);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(nav.filter((n) => n.startsWith("PUSH"))).toEqual(["PUSH ?q=print"]);
  });

  it("pushes on Enter", async () => {
    setup({});
    await screen.findByText("Tickets (3)");
    nav.length = 0;
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "pri" } });
    fireEvent.change(input, { target: { value: "prin" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(nav.filter((n) => n.startsWith("PUSH"))).toEqual(["PUSH ?q=prin"]));
  });
});
