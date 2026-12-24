import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "./Profile";

function setup(permissions: string[], status: object) {
  const fetch = vi.fn((url: string) => {
    const body = url.endsWith("/auth/me")
      ? { id: 1, role: "tech", display_name: "Ann", email: "ann@x.test", permissions }
      : url.endsWith("/auth/rmm/status") ? status : { items: [] };
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  });
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><Profile /></MemoryRouter>
    </QueryClientProvider>,
  );
  return () => fetch.mock.calls.map((c) => c[0]);
}
const status = (connected: boolean, configured = true) => ({ connected, configured, connect_url: "/api/v1/auth/rmm/connect", ws_base: null });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Profile hardware keys", () => {
  it("shows the section with rmm:act and a connected account", async () => {
    setup(["rmm:act"], status(true));
    expect(await screen.findByRole("heading", { name: "Hardware keys" })).toBeTruthy();
  });

  it("shows one connect line when configured but not connected", async () => {
    setup(["rmm:act"], status(false));
    const a = await screen.findByRole("link", { name: "connect your account to the RMM" });
    expect(a).toHaveAttribute("href", "/api/v1/auth/rmm/connect?return_to=%2Fprofile");
    expect(screen.queryByRole("heading", { name: "Hardware keys" })).toBeNull();
  });

  it("shows nothing when no RMM is configured", async () => {
    const urls = setup(["rmm:act"], status(false, false));
    await waitFor(() => expect(urls().some((u) => u.endsWith("/auth/rmm/status"))).toBe(true));
    await screen.findByText("My profile");
    expect(screen.queryByText(/hardware keys/i)).toBeNull();
  });

  it("shows nothing and asks nothing without rmm:act", async () => {
    const urls = setup(["rmm:view"], status(true));
    await screen.findByText("My profile");
    expect(screen.queryByText(/hardware keys/i)).toBeNull();
    expect(urls().some((u) => u.includes("rmm"))).toBe(false);
  });
});
