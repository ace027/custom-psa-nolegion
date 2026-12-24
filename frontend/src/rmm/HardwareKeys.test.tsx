import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import HardwareKeys from "./HardwareKeys";

const registerKey = vi.fn();
vi.mock("./webauthn", () => ({ registerKey: () => registerKey() }));

const key = (over: object = {}) => ({ cred_id: "abcdefghijklmnopqrWXYZ", aaguid: null, created_at: "2026-10-01T12:00:00Z", revoked_at: null, last_used_at: null, ...over });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function setup({ lists = [[]] as object[][], del = () => new Response(null, { status: 204 }), list = undefined as undefined | (() => Response), hash = "" } = {}) {
  const calls: string[] = [];
  let n = 0;
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (method === "DELETE") return Promise.resolve(del());
    return Promise.resolve(list ? list() : json({ items: lists[Math.min(n++, lists.length - 1)] }));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/profile${hash}`]}><HardwareKeys /></MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}
const lists = (calls: string[]) => calls.filter((c) => c.startsWith("GET")).length;
const register = () => screen.getByRole("button", { name: "Register a key" });
const removeFirst = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Remove key ending WXYZ" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove key" }));
};

beforeEach(() => { window.PublicKeyCredential = class {} as never; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); registerKey.mockReset(); });

describe("HardwareKeys", () => {
  it("lists active keys with registered and last used", async () => {
    setup({ lists: [[key(), key({ cred_id: "x".repeat(18) + "USED", last_used_at: "2026-10-05T12:00:00Z" }), key({ cred_id: "x".repeat(18) + "GONE", revoked_at: "2026-10-05T12:00:00Z" })]] });
    expect(await screen.findByText("Key ending WXYZ")).toBeTruthy();
    expect(screen.getByText(/Registered Thu 1 Oct 2026 · Never used/)).toBeTruthy();
    expect(screen.getByText(/Last used Mon 5 Oct 2026/)).toBeTruthy();
    expect(screen.queryByText("Key ending GONE")).toBeNull();
  });

  it("removes a key after a confirm and refetches", async () => {
    const calls = setup({ lists: [[key()], []] });
    fireEvent.click(await screen.findByRole("button", { name: "Remove key ending WXYZ" }));
    expect(screen.getByText(/can no longer open shells\. Devices learn about it within a few minutes/)).toBeTruthy();
    expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Remove key" }));
    expect(await screen.findByText("No hardware keys registered yet.")).toBeTruthy();
    expect(calls).toContain("DELETE /api/v1/rmm/proxy/technicians/me/credentials/abcdefghijklmnopqrWXYZ");
  });

  it("drops the registered message when a key is removed", async () => {
    registerKey.mockResolvedValue(undefined);
    setup({ lists: [[key()]] });
    await screen.findByText("Key ending WXYZ");
    fireEvent.click(register());
    expect(await screen.findByText("Key registered.")).toBeTruthy();
    await removeFirst();
    await waitFor(() => expect(screen.queryByText("Key registered.")).toBeNull());
  });

  it("refetches without an error when the key was already removed", async () => {
    setup({ lists: [[key()], []], del: () => json({ detail: "gone" }, 404) });
    await removeFirst();
    expect(await screen.findByText("No hardware keys registered yet.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the RMM banner when the RMM is unreachable", async () => {
    setup({ list: () => json({ detail: { code: "rmm_unavailable" } }, 502) });
    expect(await screen.findByText(/RMM is not reachable/)).toBeTruthy();
    expect(screen.queryByText("No hardware keys registered yet.")).toBeNull();
  });

  it("scrolls into view for #hardware-keys", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    setup({ hash: "#hardware-keys" });
    await screen.findByText("No hardware keys registered yet.");
    expect(scroll).toHaveBeenCalled();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("registers a key and refetches", async () => {
    registerKey.mockResolvedValue(undefined);
    const calls = setup({ lists: [[], [key()]] });
    await screen.findByText("No hardware keys registered yet.");
    fireEvent.click(register());
    expect(await screen.findByText("Key registered.")).toBeTruthy();
    expect(await screen.findByText("Key ending WXYZ")).toBeTruthy();
    expect(lists(calls)).toBe(2);
  });

  it("says nothing was added when the prompt is dismissed", async () => {
    registerKey.mockRejectedValue(new DOMException("x", "NotAllowedError"));
    setup();
    fireEvent.click(register());
    expect(await screen.findByText("Key registration was cancelled. No key was added.")).toBeTruthy();
  });

  it("says already registered on InvalidStateError and on 409", async () => {
    registerKey.mockRejectedValueOnce(new DOMException("x", "InvalidStateError"));
    setup();
    fireEvent.click(register());
    expect(await screen.findByText("This key is already registered")).toBeTruthy();
    registerKey.mockRejectedValueOnce(new ApiError(409, "conflict"));
    fireEvent.click(register());
    await waitFor(() => expect(registerKey).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("This key is already registered")).toBeTruthy();
  });

  it("shows the RMM message on a 422", async () => {
    registerKey.mockRejectedValue(new ApiError(422, "attestation refused"));
    setup();
    fireEvent.click(register());
    expect(await screen.findByText("attestation refused")).toBeTruthy();
  });

  it("disables the button without WebAuthn", () => {
    delete (window as { PublicKeyCredential?: unknown }).PublicKeyCredential;
    setup();
    expect((register() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/does not support hardware keys/)).toBeTruthy();
  });
});
