import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as rmmApi from "../../rmm/api";
import { LIST, PLATFORM_LIST, SCRIPT_LIST } from "../../rmm/definition.fixtures";
import RmmDraft from "./RmmDraft";
import RmmDrafts from "./RmmDrafts";

const DEFINITION = {
  id: "service.stop-one", title: "Stop a service", capability: "service", reversible: false, max_autonomy: 1, min_agent_version: "0.1.0", timeout_s: 60,
  platforms: ["windows"], params: [{ name: "svc", kind: "string", required: true, enum_values: [], max_len: null, min: null, max: null }],
  precheck: [], steps: [{ block: "service.stop", args: { name: { param: "svc" }, timeout_s: { lit: 30 } }, retries: 0, on_fail: "abort" }], verify: [], rollback: [],
};
const DRAFT = {
  id: "d1", action_id: DEFINITION.id, title: DEFINITION.title, state: "draft", revision: 3, version: null as number | null, content_id: null as string | null,
  author: "oid-1", updated_by: "oid-1", reject_reason: null as string | null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", definition: DEFINITION as unknown,
};
const SUBMITTED = { ...DRAFT, state: "submitted", revision: 4, version: 2, content_id: "cid-2" };
type Reply = [number, unknown];

function setup(path: string, draft: typeof DRAFT = DRAFT, answers: Record<string, Reply> = {}) {
  const calls: { key: string; body: unknown }[] = [];
  let current = draft;
  vi.stubGlobal("fetch", vi.fn((raw: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${raw.replace("/api/v1", "").replace("/rmm/proxy/", "")}`;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    calls.push({ key, body });
    const next = (patch: Partial<typeof DRAFT>): Reply => { current = { ...current, ...patch, revision: current.revision + 1 }; return [200, current]; };
    const [status, out] = answers[key] ?? ({
      "GET catalog/blocks": () => [200, LIST],
      "GET catalog/drafts": () => [200, [current]],
      "GET catalog/drafts/d1": () => [200, current],
      "GET /rmm/technicians": () => [200, [{ id: "oid-1", name: "Pat Admin" }]],
      "GET catalog/cid-2": () => [200, { content_id: "cid-2", definition: { ...DEFINITION, version: 2 } }],
      "POST catalog/drafts": () => [201, current],
      "PUT catalog/drafts/d1": () => next({ definition: body.definition }),
      "POST catalog/drafts/d1/validate": () => [200, { ok: true, errors: [] }],
      "POST catalog/drafts/d1/submit": () => next({ state: "submitted", version: 2, content_id: "cid-2" }),
      "POST catalog/drafts/d1/reject": () => next({ state: "draft", version: null, content_id: null, reject_reason: body.reason }),
      "GET catalog/drafts/d1/signing-request": () => [200, { format: "rmm.signing-request/1", payload: "00" }],
      "PUT catalog": () => { next({ state: "published" }); return [201, { content_id: "cid-2", id: DEFINITION.id, version: 2, capability: "service", new: true }]; },
      "DELETE catalog/drafts/d1": () => [204, null],
    } as Record<string, () => Reply>)[key]?.() ?? [404, { error: "unknown" }];
    return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(out), { status }));
  }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/rmm/admin/catalog/drafts${path}`]}>
        <Routes>
          <Route path="/rmm/admin/catalog/drafts" element={<RmmDrafts />} />
          <Route path="/rmm/admin/catalog/drafts/new" element={<RmmDraft />} />
          <Route path="/rmm/admin/catalog/drafts/:id" element={<RmmDraft />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { calls, sent: (key: string) => calls.filter((c) => c.key === key).map((c) => c.body as Record<string, never>) };
}
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("RmmDraft", () => {
  it("saves a description, and asks for one only when the RMM takes it", async () => {
    const limits = { ...PLATFORM_LIST.limits, max_description: 1000 };
    const { sent } = setup("/d1", DRAFT, { "GET catalog/blocks": [200, { ...PLATFORM_LIST, limits }] });
    await screen.findByLabelText(/^What it does/);
    type(/^What it does/, "Stops the service.\nIt is not started again. ");
    press("Save draft");
    await waitFor(() => expect(sent("PUT catalog/drafts/d1")).toHaveLength(1));
    expect(sent("PUT catalog/drafts/d1")[0].definition).toMatchObject({ description: "Stops the service.\nIt is not started again." });
    cleanup();
    setup("/d1");
    await screen.findByLabelText(/^Title/);
    expect(screen.queryByLabelText(/^What it does/)).toBeNull();
  });

  it("builds a new action from the RMM's blocks and saves it", async () => {
    const { sent } = setup("/new");
    await screen.findByRole("heading", { name: "New action" });
    type(/^Title/, "Stop it");
    type(/^Group/, "service");
    press("+ Add to steps");
    const step = within(screen.getByRole("group", { name: "Steps 1" }));
    fireEvent.change(step.getByLabelText(/Block/), { target: { value: "service.stop" } });
    fireEvent.change(step.getByLabelText(/^Name/), { target: { value: "Spooler" } });
    fireEvent.change(step.getByLabelText(/^Timeout \(seconds\)/), { target: { value: "30" } });
    press("Save draft");
    await screen.findByRole("button", { name: "Submit for signing" }); // moved on to the saved draft
    expect(sent("POST catalog/drafts")[0].definition).toMatchObject({
      title: "Stop it", capability: "service",
      steps: [{ block: "service.stop", args: { name: { lit: "Spooler" }, timeout_s: { lit: 30 } }, retries: 0, on_fail: "abort" }],
    });
  });

  it("takes script text in a box of its own, never from a parameter", async () => {
    const draft = { ...DRAFT, definition: { ...DEFINITION, capability: "script", min_agent_version: "0.3.0" } };
    const { sent } = setup("/d1", draft, { "GET catalog/blocks": [200, SCRIPT_LIST] });
    await screen.findByLabelText(/^Title/);
    const step = within(screen.getByRole("group", { name: "Steps 1" }));
    fireEvent.change(step.getByLabelText(/Block/), { target: { value: "script.run" } });
    const box = step.getByLabelText(/^Script/) as HTMLTextAreaElement;
    expect(box.tagName).toBe("TEXTAREA");
    expect(box.value).toBe("$ErrorActionPreference = 'Stop'\n");
    expect(step.queryByLabelText(/^Script: use/)).toBeNull();
    fireEvent.change(box, { target: { value: `${box.value}Get-Date\n` } });
    press("Save draft");
    await waitFor(() => expect(sent("PUT catalog/drafts/d1")).toHaveLength(1));
    expect(sent("PUT catalog/drafts/d1")[0].definition).toMatchObject({
      steps: [{ block: "script.run", args: { script: { lit: "$ErrorActionPreference = 'Stop'\nGet-Date\n" }, timeout_s: { lit: 30 } } }],
    });
  });

  it("starts a new version from a signed action", async () => {
    const { sent } = setup("/new?from=cid-2");
    await screen.findByDisplayValue("Stop a service");
    press("Save draft");
    await waitFor(() => expect(sent("POST catalog/drafts")[0].definition).toEqual(DEFINITION));
  });

  it("asks an RMM that knows platforms for them, and raises the agent version", async () => {
    const { platforms: _, ...old } = DEFINITION;
    const { sent } = setup("/new?from=cid-2", DRAFT, { "GET catalog/blocks": [200, PLATFORM_LIST], "GET catalog/cid-2": [200, { definition: old }] });
    await screen.findByDisplayValue("0.2.0");
    const group = within(screen.getByRole("group", { name: /^Runs on/ }));
    fireEvent.click(group.getByLabelText("macOS"));
    fireEvent.click(group.getByLabelText("Windows"));
    fireEvent.click(group.getByLabelText("Linux"));
    fireEvent.click(group.getByLabelText("macOS"));
    press("Save draft");
    await waitFor(() => expect(sent("POST catalog/drafts")[0].definition).toMatchObject({ platforms: ["windows", "linux"], min_agent_version: "0.2.0" }));
  });

  it("marks a saved draft that has no platforms", async () => {
    const { sent } = setup("/d1", { ...DRAFT, definition: { ...DEFINITION, platforms: undefined } }, { "GET catalog/blocks": [200, PLATFORM_LIST] });
    await screen.findByDisplayValue("Stop a service");
    press("Submit for signing");
    screen.getByText("Choose at least one.");
    screen.getByText("Enter 0.2.0 or later.");
    expect(sent("POST catalog/drafts/d1/submit")).toEqual([]);
  });

  it("does not mention platforms to an older RMM", async () => {
    const { sent } = setup("/new");
    await screen.findByDisplayValue("0.1.0");
    expect(screen.queryByText(/Runs on/)).toBeNull();
    press("Save draft");
    await waitFor(() => expect(sent("POST catalog/drafts")[0].definition).not.toHaveProperty("platforms"));
  });

  it("saves unsaved changes with the revision it read, then submits the new one", async () => {
    const { calls, sent } = setup("/d1");
    await screen.findByText("Saved. Ready to submit.");
    type(/^Title/, "Stop it now");
    screen.getByText("You have unsaved changes.");
    press("Submit for signing");
    await screen.findByRole("heading", { name: "Sign and publish version 2" });
    expect(sent("PUT catalog/drafts/d1")).toEqual([{ definition: { ...DEFINITION, title: "Stop it now" }, revision: 3 }]);
    expect(sent("POST catalog/drafts/d1/submit")).toEqual([{ revision: 4 }]);
    expect(calls.findIndex((c) => c.key.startsWith("PUT"))).toBeLessThan(calls.findIndex((c) => c.key.endsWith("/submit")));
  });

  it("marks bad fields instead of submitting", async () => {
    const { sent } = setup("/d1");
    await screen.findByDisplayValue("Stop a service");
    type(/^Title/, "");
    expect(screen.queryByText("Enter a title.")).toBeNull();
    press("Submit for signing");
    screen.getByText("Enter a title.");
    screen.getByText("Fix the marked field before you submit.");
    expect(sent("PUT catalog/drafts/d1")).toEqual([]);
    expect(sent("POST catalog/drafts/d1/submit")).toEqual([]);
  });

  it("shows what the RMM says is wrong", async () => {
    setup("/d1", DRAFT, { "POST catalog/drafts/d1/validate": [200, { ok: false, errors: [{ message: "steps must not be empty" }] }] });
    await screen.findByText("Saved. Before you can submit: steps must not be empty");
  });

  it("keeps my changes when someone else saved first, until I drop them", async () => {
    setup("/d1", DRAFT, { "PUT catalog/drafts/d1": [409, { error: "the draft was changed since it was read" }] });
    await screen.findByDisplayValue("Stop a service");
    type(/^Title/, "Mine");
    press("Save draft");
    await screen.findByText("the draft was changed since it was read");
    screen.getByDisplayValue("Mine");
    press("Drop my changes and load the saved draft");
    await screen.findByDisplayValue("Stop a service");
  });

  it("downloads the request, shows the command and publishes the signed file", async () => {
    const save = vi.spyOn(rmmApi, "saveFile").mockImplementation(() => undefined);
    const { sent } = setup("/d1", SUBMITTED);
    await screen.findByRole("heading", { name: "Sign and publish version 2" });
    expect((screen.getByLabelText(/^Title/) as HTMLInputElement).matches(":disabled")).toBe(true);
    press("Download request");
    await waitFor(() => expect(save).toHaveBeenCalledWith("service.stop-one-v2.request.json", expect.any(Blob)));
    expect((screen.getByLabelText("Signing command") as HTMLTextAreaElement).value).toBe(
      "rmm-sign review --request service.stop-one-v2.request.json --trust trust.json --backend card --out service.stop-one-v2.env",
    );
    const file = new File(["signed"], "service.stop-one-v2.env");
    fireEvent.change(screen.getByTestId("file-input"), { target: { files: [file] } });
    press("Publish");
    await screen.findByText(/Signed and in the catalog/);
    expect(sent("PUT catalog")).toEqual([file]);
    expect(screen.getByRole("link", { name: "write a new version" }).getAttribute("href")).toBe("/rmm/admin/catalog/drafts/new?from=cid-2");
  });

  it("says when the signed file is another action", async () => {
    setup("/d1", SUBMITTED, { "PUT catalog": [200, { content_id: "cid-9", id: "disk.clean", version: 5, capability: "service", new: false }] });
    await screen.findByRole("heading", { name: "Sign and publish version 2" });
    fireEvent.change(screen.getByTestId("file-input"), { target: { files: [new File(["x"], "x.env")] } });
    press("Publish");
    await screen.findByText(/That file is disk.clean v5/);
  });

  it("never puts odd characters from an id into the command", async () => {
    setup("/d1", { ...SUBMITTED, action_id: "a.b; rm -rf $HOME" });
    const command = (await screen.findByLabelText("Signing command")) as HTMLTextAreaElement;
    expect(command.value).toContain("--request a.b__rm_-rf______-v2.request.json ");
  });

  it("rejects with a reason and opens the draft again", async () => {
    const { sent } = setup("/d1", SUBMITTED);
    await screen.findByRole("heading", { name: "Sign and publish version 2" });
    press("Reject");
    expect((screen.getByRole("button", { name: "Reject" }) as HTMLButtonElement).disabled).toBe(true);
    type(/^Reason/, " Wrong service ");
    press("Reject");
    await screen.findByText("Rejected: Wrong service");
    expect(sent("POST catalog/drafts/d1/reject")).toEqual([{ reason: "Wrong service" }]);
    screen.getByRole("button", { name: "Submit for signing" });
  });

  it("deletes after a confirmation and returns to the list", async () => {
    const { sent } = setup("/d1");
    await screen.findByDisplayValue("Stop a service");
    press("Delete draft");
    expect(sent("DELETE catalog/drafts/d1")).toEqual([]);
    press("Delete draft");
    await screen.findByRole("heading", { name: "Action catalog" });
    expect(sent("DELETE catalog/drafts/d1").length).toBe(1);
  });
});

describe("RmmDrafts", () => {
  it("lists drafts with state, author and rejection reason, and filters by state", async () => {
    setup("", { ...DRAFT, reject_reason: "Wrong service" });
    const table = within(await screen.findByRole("table"));
    await table.findByText("Pat Admin");
    table.getByText("Draft");
    table.getByText("Wrong service");
    expect(table.getByRole("link", { name: "Stop a service" }).getAttribute("href")).toBe("/rmm/admin/catalog/drafts/d1");
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "published" } });
    screen.getByText("No drafts in this state.");
  });

  it("shows the RMM's own message when it cannot list them", async () => {
    setup("", DRAFT, { "GET catalog/drafts": [422, { error: "try later" }] });
    await screen.findByText("try later");
  });
});
