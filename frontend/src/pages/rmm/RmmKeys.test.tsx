import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import RmmKeys from "./RmmKeys";

const registerKey = vi.fn();
vi.mock("../../rmm/webauthn", () => ({ registerKey: () => registerKey() }));

function setup(perms: string[]) {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ id: 1, permissions: perms }), { status: 200 }))));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><RmmKeys /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const click = async () => {
  const btn = await screen.findByRole("button", { name: "Register a key" });
  fireEvent.click(btn);
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); registerKey.mockReset(); });

describe("RmmKeys", () => {
  it("registers a key", async () => {
    vi.stubGlobal("PublicKeyCredential", class {});
    window.PublicKeyCredential = class {} as never;
    registerKey.mockResolvedValue(undefined);
    setup(["rmm:act"]);
    await click();
    expect(await screen.findByText("Key registered.")).toBeTruthy();
  });

  it("says nothing was added when the prompt is dismissed", async () => {
    window.PublicKeyCredential = class {} as never;
    registerKey.mockRejectedValue(new DOMException("x", "NotAllowedError"));
    setup(["rmm:act"]);
    await click();
    expect(await screen.findByText("Key registration was cancelled. No key was added.")).toBeTruthy();
  });

  it("says already registered on InvalidStateError and on 409", async () => {
    window.PublicKeyCredential = class {} as never;
    registerKey.mockRejectedValueOnce(new DOMException("x", "InvalidStateError"));
    setup(["rmm:act"]);
    await click();
    expect(await screen.findByText("This key is already registered")).toBeTruthy();
    registerKey.mockRejectedValueOnce(new ApiError(409, "conflict"));
    fireEvent.click(screen.getByRole("button", { name: "Register a key" }));
    await waitFor(() => expect(registerKey).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("This key is already registered")).toBeTruthy();
  });

  it("shows the RMM message on a 422", async () => {
    window.PublicKeyCredential = class {} as never;
    registerKey.mockRejectedValue(new ApiError(422, "attestation refused"));
    setup(["rmm:act"]);
    await click();
    expect(await screen.findByText("attestation refused")).toBeTruthy();
  });

  it("disables the button without WebAuthn", async () => {
    delete (window as { PublicKeyCredential?: unknown }).PublicKeyCredential;
    setup(["rmm:act"]);
    const btn = await screen.findByRole("button", { name: "Register a key" });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/does not support hardware keys/)).toBeTruthy();
  });

  it("is hidden without rmm:act", async () => {
    window.PublicKeyCredential = class {} as never;
    setup(["rmm:view"]);
    expect(await screen.findByText("You do not have permission to register keys.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Register a key" })).toBeNull();
  });
});
