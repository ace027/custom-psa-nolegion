import { describe, expect, it } from "vitest";
import { argLabel, argsFor, blankDefinition, capturedBefore, cleaned, forNewDraft, problems, setParam, toDefinition, whatItDoes } from "./definition";
import { LIST, PLATFORM_LIST, SCRIPT_LIST } from "./definition.fixtures";
import type { ActionDefinition, ActionStep, CatalogParam } from "./types";

const step = (block: string, args: ActionStep["args"] = {}): ActionStep => ({ block, args, retries: 0, on_fail: "abort" });
const param = (name: string, over: Partial<CatalogParam> = {}): CatalogParam => ({ name, kind: "string", required: true, enum_values: [], ...over });
const valid = (over: Partial<ActionDefinition> = {}): ActionDefinition => ({
  ...blankDefinition(), id: "service.stop-one", title: "Stop", capability: "service", params: [param("svc")],
  steps: [step("service.stop", { name: { param: "svc" }, timeout_s: { lit: 30 } })], ...over,
});

describe("problems", () => {
  it("accepts a complete action", () => expect(problems(valid(), LIST)).toEqual({}));

  it("names every empty field of a new action", () => {
    expect(Object.keys(problems(blankDefinition(), LIST)).sort()).toEqual(["capability", "id", "steps", "title"]);
  });

  it.each([
    ["an id of one word", { id: "spooler" }, "id"],
    ["a time over the limit", { timeout_s: 901 }, "timeout_s"],
    ["silent use of an action that cannot be undone", { max_autonomy: 3 }, "max_autonomy"],
    ["two parameters of one name", { params: [param("svc"), param("svc")] }, "params.0.name"],
    ["a choice without choices", { params: [param("svc", { kind: "enum", enum_values: [" "] })] }, "params.0.enum_values"],
    ["limits the wrong way round", { params: [param("svc"), param("n", { kind: "int", min: 5, max: 1 })] }, "params.1.max"],
    ["too many steps", { precheck: [step("files.restore"), step("files.restore"), step("files.restore")] }, "steps"],
    ["an unknown block", { precheck: [step("disk.wipe")] }, "precheck.0.block"],
    ["a block of another group", { capability: "files.write" }, "steps.0.block"],
    ["an empty text", { steps: [step("service.stop", { name: { lit: " " }, timeout_s: { lit: 1 } })] }, "steps.0.args.name"],
    ["a missing number", { steps: [step("service.stop", { name: { lit: "x" }, timeout_s: { lit: null } })] }, "steps.0.args.timeout_s"],
    ["a parameter of another type", { steps: [step("service.stop", { name: { lit: "x" }, timeout_s: { param: "svc" } })] }, "steps.0.args.timeout_s"],
    ["a value nothing captured", { steps: [step("service.query", { name: { snapshot: "service.query" } })] }, "steps.0.args.name"],
  ] as [string, Partial<ActionDefinition>, string][])("reports %s", (_, over, path) => {
    expect(problems(valid(over), LIST)[path]).toBeTruthy();
  });
});

describe("platforms", () => {
  const ready = { platforms: ["linux"], min_agent_version: "0.2.0" };
  it("are asked for only when the RMM knows them", () => {
    expect(problems(valid(ready), PLATFORM_LIST)).toEqual({});
    expect(problems(valid({ ...ready, platforms: [] }), PLATFORM_LIST)).toEqual({ platforms: "Choose at least one." });
    expect(problems(valid({ ...ready, platforms: undefined }), PLATFORM_LIST)).toEqual({ platforms: "Choose at least one." });
    expect(problems(valid(), LIST)).toEqual({});
  });

  it.each([
    ["0.1.9", "Enter 0.2.0 or later."],
    ["0.2.0-rc.1", "Enter 0.2.0 or later."],
    ["0.2", "Enter a version, such as 0.2.0."],
    ["", "Enter a version, such as 0.2.0."],
    ["0.2.0", undefined],
    ["0.10.0", undefined],
    ["1.0.0-rc.1", undefined],
  ])("checks the agent version %s", (min_agent_version, message) => {
    expect(problems(valid({ ...ready, min_agent_version }), PLATFORM_LIST).min_agent_version).toBe(message);
  });

  it("raise only a version that is too old in a new draft", () => {
    expect(forNewDraft(blankDefinition(), PLATFORM_LIST).min_agent_version).toBe("0.2.0");
    expect(forNewDraft(valid({ min_agent_version: "0.10.0" }), PLATFORM_LIST).min_agent_version).toBe("0.10.0");
    expect(forNewDraft(blankDefinition(), LIST)).toEqual(blankDefinition());
  });

  it("are not added to a definition that has none, and survive a broken value", () => {
    expect("platforms" in cleaned(toDefinition({ id: "a.b" }))).toBe(false);
    expect(toDefinition({ platforms: "windows" }).platforms).toEqual([]);
    expect(toDefinition({ platforms: ["linux", 3] }).platforms).toEqual(["linux"]);
  });
});

describe("descriptions", () => {
  const list = { ...LIST, limits: { ...LIST.limits, max_description: 10 } };

  it.each([
    ["", undefined],
    ["Stops\nit.", undefined],
    ["ééééé", undefined],
    ["éééééé", "Use at most 10 bytes. This is 12."],
    ["a\tb", "Use plain text without tabs or other control characters."],
  ])("checks %j", (description, message) => expect(problems(valid({ description }), list).description).toBe(message));

  it("are sent trimmed, and left out when empty", () => {
    expect(cleaned(valid({ description: " Stops it.\n" })).description).toBe("Stops it.");
    expect("description" in cleaned(valid({ description: " " }))).toBe(false);
    expect("description" in cleaned(toDefinition({ id: "a.b" }))).toBe(false);
    expect(toDefinition({ description: 3 }).description).toBe("");
  });

  it("fall back to our own text only for the first spooler action", () => {
    const spooler = { id: "printing.spooler-restart", version: 1 };
    expect(whatItDoes(spooler)).toMatch(/Those jobs do not print/);
    expect(whatItDoes({ ...spooler, description: "Signed text" })).toBe("Signed text");
    expect(whatItDoes({ ...spooler, version: 2, description: null })).toBeNull();
    expect(whatItDoes({ id: "dns.flush", version: 1, description: null })).toBeNull();
  });
});

describe("definition helpers", () => {
  it("offers captured values only to later steps", () => {
    const d = valid({ precheck: [step("service.query"), step("files.restore")] });
    expect(capturedBefore(d, "precheck", 0, LIST.blocks)).toEqual([]);
    expect(capturedBefore(d, "precheck", 1, LIST.blocks)).toEqual(["service.query"]);
    expect(capturedBefore(d, "rollback", 0, LIST.blocks)).toEqual(["service.query"]);
  });

  it("renames a parameter in the steps that use it, but not while two share a name", () => {
    const used = (d: ActionDefinition) => d.steps[0].args.name;
    expect(used(setParam(valid(), 0, param("service")))).toEqual({ param: "service" });
    const two = valid({ params: [param("svc"), param("other")] });
    const clash = setParam(two, 1, param("svc"));
    expect(used(clash)).toEqual({ param: "svc" });
    expect(used(setParam(clash, 1, param("svc2")))).toEqual({ param: "svc" });
  });

  it("keeps fields it does not know, drops the version and survives a broken draft", () => {
    const d = toDefinition({ version: 4, platforms: ["windows"], steps: [{ block: "x", note: "n" }, 7], params: "?" });
    expect(d).toMatchObject({ platforms: ["windows"], params: [], steps: [{ block: "x", note: "n", args: {}, retries: 0, on_fail: "abort" }] });
    expect("version" in d).toBe(false);
    expect(toDefinition(null)).toEqual(blankDefinition());
  });

  it("keeps matching values when the block changes", () => {
    const [query, stop] = LIST.blocks;
    expect(argsFor(stop, query, { name: { lit: "Spooler" } })).toEqual({ name: { lit: "Spooler" }, timeout_s: { lit: null } });
    expect(argsFor(undefined, stop, { name: { lit: "x" } })).toEqual({});
  });

  it("drops empty choices and outer spaces, never a step's value", () => {
    const d = cleaned(valid({ title: " Stop ", params: [param("svc", { kind: "enum", enum_values: ["a ", "", "b"] })], steps: [step("service.query", { name: { lit: " x " } })] }));
    expect(d.title).toBe("Stop");
    expect(d.params[0].enum_values).toEqual(["a", "b"]);
    expect(d.steps[0].args.name).toEqual({ lit: " x " });
  });

  it("writes argument names as words", () => expect([argLabel("timeout_s"), argLabel("root")]).toEqual(["Timeout (seconds)", "Root"]));
});

describe("scripts", () => {
  const FIRST = "$ErrorActionPreference = 'Stop'";
  const script = (value: ActionStep["args"][string]) => step("script.run", { script: value, timeout_s: { lit: 120 } });
  const action = (over: Partial<ActionDefinition> = {}) =>
    valid({ capability: "script", platforms: ["windows"], min_agent_version: "0.3.0", steps: [script({ lit: `${FIRST}\r\nGet-Date` })], ...over });

  it("are accepted with their first line, whatever the line ending", () => expect(problems(action(), SCRIPT_LIST)).toEqual({}));

  it.each([
    ["another first line", { steps: [script({ lit: `# hi\n${FIRST}` })] }, "steps.0.args.script"],
    ["text from a parameter", { steps: [script({ param: "svc" })] }, "steps.0.args.script"],
    ["too much text in all", { steps: [script({ lit: FIRST })], rollback: [script({ lit: `${FIRST}\n${"é".repeat(20)}` })] }, "rollback.0.args.script"],
    ["an agent that cannot run them", { min_agent_version: "0.2.0" }, "min_agent_version"],
  ] as [string, Partial<ActionDefinition>, string][])("report %s", (_, over, path) => {
    expect(Object.keys(problems(action(over), SCRIPT_LIST))).toEqual([path]);
  });
});
