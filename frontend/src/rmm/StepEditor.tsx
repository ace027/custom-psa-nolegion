import { Button, Field, inputCls } from "../ui";
import { argLabel, argsFor, capturedBefore, emptyArg, paramsFor, STAGES } from "./definition";
import NumberInput from "./NumberInput";
import type { ActionArg, ActionBlock, ActionBlockList, ActionDefinition, ActionStep, StageKey } from "./types";

type Errors = Record<string, string>;

/** Where an argument's value comes from, as the value of its select. */
const sourceOf = (a: ActionArg | undefined) => (!a || "lit" in a ? "lit" : "param" in a ? `param:${a.param}` : `snapshot:${a.snapshot}`);

function ArgField({ arg, value, params, captured, error, onChange }: {
  arg: ActionBlock["args"][number];
  value: ActionArg | undefined;
  params: string[];
  captured: string[];
  error?: string;
  onChange: (v: ActionArg | undefined) => void;
}) {
  const label = argLabel(arg.name);
  const source = sourceOf(value);
  const options = [
    ["lit", "Fixed value"],
    ...params.map((p) => [`param:${p}`, `Parameter ${p}`]),
    ...captured.map((b) => [`snapshot:${b}`, `Value captured by ${b}`]),
  ];
  if (!options.some(([v]) => v === source)) options.push([source, `${source.slice(source.indexOf(":") + 1)} (not available)`]);
  const lit = value && "lit" in value ? value.lit : null;
  const isLit = source === "lit";
  if (arg.literal_only)
    return (
      <Field label={label} required={arg.required} error={error} hint="Runs with full rights on the device. A parameter such as days_old arrives as $env:RMM_PARAM_DAYS_OLD; never run one as code. Do not write secrets here or in the output.">
        <textarea className={`${inputCls} font-mono`} rows={12} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={typeof lit === "string" ? lit : ""} onChange={(e) => onChange({ lit: e.target.value })} />
      </Field>
    );
  const pick = (s: string) => {
    if (s === "lit") onChange(arg.required ? emptyArg(arg.kind) : undefined);
    else if (s.startsWith("param:")) onChange({ param: s.slice(6) });
    else onChange({ snapshot: s.slice(9) });
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {isLit && (
        <Field label={label} required={arg.required} error={error}>
          {arg.kind === "bool" ? (
            <select className={inputCls} value={lit === null ? "" : String(lit)} onChange={(e) => onChange(e.target.value ? { lit: e.target.value === "true" } : undefined)}>
              {!arg.required && <option value="">Not set</option>}
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          ) : arg.kind === "int" ? (
            <NumberInput value={lit as number | null} onChange={(n) => onChange(n === null && !arg.required ? undefined : { lit: n })} />
          ) : (
            <input className={inputCls} value={typeof lit === "string" ? lit : ""} onChange={(e) => onChange(!e.target.value && !arg.required ? undefined : { lit: e.target.value })} />
          )}
        </Field>
      )}
      {options.length > 1 && (
        <Field label={isLit ? `${label}: use` : label} required={!isLit && arg.required} error={isLit ? undefined : error}>
          <select className={inputCls} value={source} onChange={(e) => pick(e.target.value)}>
            {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          </select>
        </Field>
      )}
    </div>
  );
}

/** One of the four step lists of an action. */
export default function StepEditor({ stage, definition, list, errors, readOnly, onChange }: {
  stage: StageKey;
  definition: ActionDefinition;
  list: ActionBlockList;
  errors: Errors;
  readOnly: boolean;
  onChange: (steps: ActionStep[]) => void;
}) {
  const { label, hint } = STAGES.find((s) => s.key === stage)!;
  const steps = definition[stage];
  const allowed = list.capabilities.find((c) => c.name === definition.capability)?.block_capabilities;
  const blocks = list.blocks.filter((b) => !allowed || allowed.includes(b.capability));
  const set = (i: number, patch: Partial<ActionStep>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const swap = (i: number, j: number) => {
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <section aria-label={label} className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <div>
        <h2 className="font-semibold">{label}</h2>
        <p className="text-sm text-slate-500">{hint}</p>
      </div>
      {steps.length === 0 && readOnly && <p className="text-sm text-slate-500">None.</p>}
      <ol className="space-y-3">
        {steps.map((s, i) => {
          const at = `${stage}.${i}`;
          const name = `${label} ${i + 1}`;
          const block = list.blocks.find((b) => b.name === s.block);
          const captured = capturedBefore(definition, stage, i, list.blocks);
          return (
            <li key={i}>
              <div role="group" aria-label={name} className="space-y-3 rounded-lg border border-slate-200 p-3">
                <Field label={`${i + 1}. Block`} required error={errors[`${at}.block`]}>
                  <select
                    className={inputCls}
                    value={s.block}
                    onChange={(e) => {
                      const next = list.blocks.find((b) => b.name === e.target.value);
                      set(i, { block: e.target.value, args: argsFor(next, block, s.args, list.limits.script_first_line) });
                    }}
                  >
                    <option value="">Select…</option>
                    {s.block && !blocks.some((b) => b.name === s.block) && <option value={s.block}>{s.block} (not available)</option>}
                    {blocks.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                  </select>
                </Field>
                {(block?.args ?? []).map((a) => (
                  <ArgField
                    key={a.name}
                    arg={a}
                    value={s.args[a.name]}
                    params={paramsFor(definition, a.kind).map((p) => p.name)}
                    captured={a.kind === "string" ? captured : []}
                    error={errors[`${at}.args.${a.name}`]}
                    onChange={(v) => {
                      const args = { ...s.args };
                      if (v) args[a.name] = v;
                      else delete args[a.name];
                      set(i, { args });
                    }}
                  />
                ))}
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Tries again">
                    <select className={inputCls} value={s.retries} onChange={(e) => set(i, { retries: Number(e.target.value) })}>
                      {Array.from({ length: Math.max(list.limits.max_retries, s.retries) + 1 }, (_, n) => (
                        <option key={n} value={n}>{n === 0 ? "No" : n === 1 ? "Once" : `${n} times`}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="If it still fails">
                    <select className={inputCls} value={s.on_fail} onChange={(e) => set(i, { on_fail: e.target.value as ActionStep["on_fail"] })}>
                      <option value="abort">Stop</option>
                      <option value="continue">Carry on</option>
                    </select>
                  </Field>
                </div>
                {!readOnly && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={i === 0} aria-label={`Move ${name} up`} onClick={() => swap(i, i - 1)}>Move up</Button>
                    <Button type="button" variant="secondary" className="min-h-11 sm:min-h-0" disabled={i === steps.length - 1} aria-label={`Move ${name} down`} onClick={() => swap(i, i + 1)}>Move down</Button>
                    <Button type="button" variant="danger" className="min-h-11 sm:min-h-0" aria-label={`Remove ${name}`} onClick={() => onChange(steps.filter((_, j) => j !== i))}>Remove</Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {errors[stage] && <p className="text-xs text-red-700">⚠ {errors[stage]}</p>}
      {!readOnly && (
        <Button type="button" variant="secondary" className="min-h-11 w-full sm:min-h-0 sm:w-auto" onClick={() => onChange([...steps, { block: "", args: {}, retries: 0, on_fail: "abort" }])}>
          + Add to {label.toLowerCase()}
        </Button>
      )}
    </section>
  );
}
