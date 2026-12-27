import type { Tone } from "../components/StatusBadge";
import type { ActionArg, ActionBlock, ActionBlockList, ActionDefinition, ActionStep, CatalogItem, CatalogParam, DraftState, StageKey } from "./types";

export const STAGES: { key: StageKey; label: string; hint: string }[] = [
  { key: "precheck", label: "Checks before", hint: "Run first, before anything is changed." },
  { key: "steps", label: "Steps", hint: "What the action does, in order. At least one is needed." },
  { key: "verify", label: "Checks after", hint: "Confirm that it worked." },
  { key: "rollback", label: "Undo steps", hint: "Run when a step or a check after it fails." },
];
export const DRAFT_STATE: Record<DraftState, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Waiting for signature", tone: "warning" },
  published: { label: "Published", tone: "success" },
};
export const PARAM_KIND_LABEL: Record<CatalogParam["kind"], string> = { string: "Text", int: "Whole number", bool: "Yes or no", enum: "Choice from a list" };
const PLATFORM_LABEL: Record<string, string> = { windows: "Windows", linux: "Linux", macos: "macOS" };
export const platformLabel = (p: string) => PLATFORM_LABEL[p] ?? p;

// Signed before actions could carry a description; adding one would need a new signature.
const SPOOLER_V1 =
  "Stops the print spooler, moves the waiting print jobs aside and starts the spooler again. Those jobs do not print: people have to print them again. If the action fails, the jobs are put back.";
/** What an action does, for the technician about to run it. */
export const whatItDoes = (c: Pick<CatalogItem, "id" | "version" | "description">): string | null =>
  c.description || (c.id === "printing.spooler-restart" && Number(c.version) === 1 ? SPOOLER_V1 : null);

export const AUTONOMY_LABEL = ["Never", "Suggest it, a person approves", "Run it and notify", "Run it silently"];
const FITS: Record<string, CatalogParam["kind"][]> = { string: ["string", "enum"], int: ["int"], bool: ["bool"] };

export const blankDefinition = (): ActionDefinition => ({
  id: "", title: "", capability: "", reversible: false, max_autonomy: 1, min_agent_version: "0.1.0", timeout_s: 300,
  params: [], precheck: [], steps: [], verify: [], rollback: [],
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const objects = (v: unknown) => (Array.isArray(v) ? v.filter(isObject) : []);

/** A stored definition as the form needs it. A draft may be incomplete; fields this page does not know are kept. */
export function toDefinition(raw: unknown): ActionDefinition {
  const src: Record<string, unknown> = isObject(raw) ? { ...raw } : {};
  delete src.version; // the RMM assigns it on submit
  const steps = (v: unknown) =>
    objects(v).map((s) => ({
      ...s,
      block: typeof s.block === "string" ? s.block : "",
      args: Object.fromEntries(Object.entries(isObject(s.args) ? s.args : {}).filter(([, a]) => isObject(a))),
      retries: typeof s.retries === "number" ? s.retries : 0,
      on_fail: s.on_fail === "continue" ? "continue" : "abort",
    })) as ActionStep[];
  return {
    ...blankDefinition(),
    ...src,
    ...(src.platforms !== undefined && { platforms: Array.isArray(src.platforms) ? src.platforms.filter((p) => typeof p === "string") : [] }),
    ...(src.description !== undefined && { description: typeof src.description === "string" ? src.description : "" }),
    params: objects(src.params).map((p) => ({ name: "", kind: "string", required: false, enum_values: [], ...p })) as CatalogParam[],
    precheck: steps(src.precheck),
    steps: steps(src.steps),
    verify: steps(src.verify),
    rollback: steps(src.rollback),
  };
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

/** Whether version `a` comes before release `b`. A pre-release comes before its release. */
function isBefore(a: string, b: string): boolean {
  const [x, y] = [VERSION.exec(a.trim()), VERSION.exec(b)];
  if (!x || !y) return false;
  for (const i of [1, 2, 3]) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) < Number(y[i]);
  return !!x[4];
}

/** A definition a new draft starts from, with its agent version raised to the oldest the RMM still accepts. */
export function forNewDraft(d: ActionDefinition, { limits }: ActionBlockList): ActionDefinition {
  const lowest = limits.lowest_min_agent_version;
  return lowest && isBefore(d.min_agent_version, lowest) ? { ...d, min_agent_version: lowest } : d;
}

/** What is saved: surrounding spaces and empty list lines dropped. Step values are kept exactly. */
export function cleaned({ description, ...d }: ActionDefinition): ActionDefinition {
  const text = description?.trim();
  return {
    ...d,
    ...(text ? { description: text } : {}),
    id: d.id.trim(),
    title: d.title.trim(),
    min_agent_version: d.min_agent_version.trim(),
    params: d.params.map((p) => ({ ...p, enum_values: (p.enum_values ?? []).map((v) => v.trim()).filter(Boolean) })),
  };
}

export const paramsFor = (d: ActionDefinition, kind: string) => d.params.filter((p) => p.name && FITS[kind]?.includes(p.kind));

/** Blocks a step at this place can read a captured value from: those of earlier steps. */
export function capturedBefore(d: ActionDefinition, stage: StageKey, index: number, blocks: ActionBlock[]): string[] {
  const at = STAGES.findIndex((s) => s.key === stage);
  const before = STAGES.slice(0, at).flatMap((s) => d[s.key]).concat(d[stage].slice(0, index));
  return [...new Set(before.map((s) => s.block))].filter((b) => blocks.find((x) => x.name === b)?.produces_snapshot);
}

const SCRIPT_BLOCK = "script.run";

/** Script text with every hidden character spelled out, so that what is shown is what runs. */
const visible = (text: string) =>
  text.replace(/\r\n/g, "\n").replace(/[^\P{C}\t\n]|[\u2028\u2029]/gu, (c) => `«U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}»`);

/** Every script of an action in the order the stages are listed, for the technician about to run it. */
export const scriptsOf = (d: ActionDefinition): { label: string; text: string }[] =>
  STAGES.flatMap(({ key, label }) =>
    d[key].flatMap((s, i) => {
      const a = s.args.script;
      return s.block === SCRIPT_BLOCK ? [{ label: `${label} ${i + 1}`, text: a && "lit" in a ? visible(String(a.lit)) : "" }] : [];
    }));

export const emptyArg = (kind: string): ActionArg => ({ lit: kind === "bool" ? false : kind === "int" ? null : "" });

/** The arguments of a step after its block changed: values of the same name and kind stay. Script text starts with the line the RMM requires. */
export function argsFor(block: ActionBlock | undefined, was: ActionBlock | undefined, args: ActionStep["args"], scriptFirstLine?: string): ActionStep["args"] {
  const out: ActionStep["args"] = {};
  for (const a of block?.args ?? []) {
    const same = was?.args.some((w) => w.name === a.name && w.kind === a.kind);
    if (same && args[a.name]) out[a.name] = args[a.name];
    else if (a.required) out[a.name] = a.literal_only && scriptFirstLine ? { lit: `${scriptFirstLine}\n` } : emptyArg(a.kind);
  }
  return out;
}

/** Changes one parameter. Steps that use it follow a rename, unless two parameters share the name. */
export function setParam(d: ActionDefinition, index: number, next: CatalogParam): ActionDefinition {
  const old = d.params[index].name;
  const params = d.params.map((p, i) => (i === index ? next : p));
  const others = d.params.filter((_, i) => i !== index).map((p) => p.name);
  if (old === next.name || others.includes(old) || others.includes(next.name)) return { ...d, params };
  const follow = (steps: ActionStep[]) =>
    steps.map((s) => ({
      ...s,
      args: Object.fromEntries(Object.entries(s.args).map(([k, a]) => [k, "param" in a && a.param === old ? { param: next.name } : a])),
    }));
  return { ...d, params, precheck: follow(d.precheck), steps: follow(d.steps), verify: follow(d.verify), rollback: follow(d.rollback) };
}

/** A parameter of another kind keeps only the limits that kind has. */
export const withKind = (p: CatalogParam, kind: CatalogParam["kind"]): CatalogParam => ({
  ...p, kind, enum_values: [], max_len: null, min: null, max: null,
});

/** "timeout_s" reads "Timeout (seconds)". */
export function argLabel(name: string): string {
  const seconds = name.endsWith("_s");
  const words = (seconds ? name.slice(0, -2) : name).replace(/_/g, " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}${seconds ? " (seconds)" : ""}`;
}

const isWhole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);

/** Problems to show beside their fields, by path. The RMM checks everything again and has the last word. */
export function problems(d: ActionDefinition, { blocks, capabilities, platforms, limits }: ActionBlockList): Record<string, string> {
  const out: Record<string, string> = {};
  if (!/^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/.test(d.id.trim()) || d.id.trim().length > 64)
    out.id = "Use lowercase words joined by dots, such as printing.spooler-restart.";
  if (!d.title.trim()) out.title = "Enter a title.";
  const text = d.description?.trim() ?? "";
  const bytes = new TextEncoder().encode(text).length;
  if (limits.max_description && bytes > limits.max_description) out.description = `Use at most ${limits.max_description} bytes. This is ${bytes}.`;
  else if (/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(text)) out.description = "Use plain text without tabs or other control characters.";
  if (!d.capability) out.capability = "Choose a group.";
  const lowest = limits.lowest_min_agent_version;
  if (!VERSION.test(d.min_agent_version.trim())) out.min_agent_version = `Enter a version, such as ${lowest ?? "0.1.0"}.`;
  else if (lowest && isBefore(d.min_agent_version, lowest)) out.min_agent_version = `Enter ${lowest} or later.`;
  if (platforms && !d.platforms?.length) out.platforms = "Choose at least one.";
  if (!isWhole(d.timeout_s) || d.timeout_s < 1 || d.timeout_s > limits.max_timeout_s) out.timeout_s = `Enter a whole number from 1 to ${limits.max_timeout_s}.`;
  if (!d.reversible && d.max_autonomy > 1) out.max_autonomy = "An action that cannot be undone needs a person to approve it.";

  d.params.forEach((p, i) => {
    const at = `params.${i}`;
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(p.name)) out[`${at}.name`] = "Use lowercase letters, digits and _, starting with a letter.";
    else if (d.params.some((o, j) => j !== i && o.name === p.name)) out[`${at}.name`] = "Another parameter has this name.";
    if (p.kind === "enum" && !(p.enum_values ?? []).some((v) => v.trim())) out[`${at}.enum_values`] = "Enter at least one choice.";
    if (p.max_len != null && (!isWhole(p.max_len) || p.max_len < 1 || p.max_len > limits.max_string_len)) out[`${at}.max_len`] = `Enter a whole number from 1 to ${limits.max_string_len}.`;
    for (const k of ["min", "max"] as const) if (p[k] != null && !isWhole(p[k])) out[`${at}.${k}`] = "Enter a whole number.";
    if (isWhole(p.min) && isWhole(p.max) && p.min > p.max) out[`${at}.max`] = "Enter a number that is not below the lowest.";
  });

  if (d.steps.length === 0) out.steps = "Add at least one step.";
  const total = STAGES.reduce((n, s) => n + d[s.key].length, 0);
  if (total > limits.max_steps) out.steps = `An action can have ${limits.max_steps} steps in all. This one has ${total}.`;
  const allowed = capabilities.find((c) => c.name === d.capability)?.block_capabilities;
  let scriptBytes = 0;
  for (const { key } of STAGES)
    d[key].forEach((s, i) => {
      const at = `${key}.${i}`;
      const block = blocks.find((b) => b.name === s.block);
      if (!block) return void (out[`${at}.block`] = s.block ? "This block no longer exists. Choose another." : "Choose a block.");
      if (allowed && !allowed.includes(block.capability)) out[`${at}.block`] = `A ${d.capability} action cannot use this block.`;
      const captured = capturedBefore(d, key, i, blocks);
      for (const a of block.args) {
        const v = s.args[a.name];
        const path = `${at}.args.${a.name}`;
        if (!v) {
          if (a.required) out[path] = "Enter a value.";
        } else if (a.literal_only) {
          const script = "lit" in v && typeof v.lit === "string" ? v.lit : "";
          const first = limits.script_first_line;
          scriptBytes += new TextEncoder().encode(script).length;
          if (!script.trim()) out[path] = "Enter the text here. It cannot come from a parameter.";
          else if (first && script.split(/\r?\n/, 1)[0] !== first) out[path] = `The first line must be exactly: ${first}`;
          else if (limits.max_script_bytes && scriptBytes > limits.max_script_bytes) out[path] = `All scripts together can have ${limits.max_script_bytes} bytes. This is ${scriptBytes}.`;
          const oldest = limits.script_min_agent_version;
          if (oldest && !out.min_agent_version && isBefore(d.min_agent_version, oldest)) out.min_agent_version = `Scripts need ${oldest} or later.`;
        } else if ("param" in v) {
          if (!paramsFor(d, a.kind).some((p) => p.name === v.param)) out[path] = "This parameter is missing or of another type.";
        } else if ("snapshot" in v) {
          if (!captured.includes(v.snapshot)) out[path] = "No earlier step captures this value.";
        } else if (a.kind === "int" ? !isWhole(v.lit) : a.kind === "string" && (typeof v.lit !== "string" || !v.lit.trim())) {
          out[path] = a.kind === "int" ? "Enter a whole number." : "Enter a value.";
        }
      }
    });
  return out;
}
