import { Button, Field, inputCls } from "../ui";
import { PARAM_KIND_LABEL, withKind } from "./definition";
import NumberInput from "./NumberInput";
import type { ActionBlockList, CatalogParam } from "./types";

/** The values a technician fills in when running the action. */
export default function ParamEditor({ params, limits, errors, readOnly, onChange, onAdd, onRemove }: {
  params: CatalogParam[];
  limits: ActionBlockList["limits"];
  errors: Record<string, string>;
  readOnly: boolean;
  onChange: (index: number, next: CatalogParam) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const full = params.length >= limits.max_params;
  return (
    <section aria-label="Parameters" className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <div>
        <h2 className="font-semibold">Parameters</h2>
        <p className="text-sm text-slate-500">
          What the technician fills in when they run the action. Never ask for a password or other secret: the values are kept with the run, where every technician can read them.
        </p>
      </div>
      {params.length === 0 && readOnly && <p className="text-sm text-slate-500">None.</p>}
      {params.map((p, i) => {
        const at = `params.${i}`;
        const set = (patch: Partial<CatalogParam>) => onChange(i, { ...p, ...patch });
        return (
          <div key={i} role="group" aria-label={`Parameter ${i + 1}`} className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" required error={errors[`${at}.name`]}>
                <input className={inputCls} value={p.name} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="Type">
                <select className={inputCls} value={p.kind} onChange={(e) => onChange(i, withKind(p, e.target.value as CatalogParam["kind"]))}>
                  {Object.entries(PARAM_KIND_LABEL).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
                </select>
              </Field>
              <Field label="Must be filled in">
                <select className={inputCls} value={String(p.required)} onChange={(e) => set({ required: e.target.value === "true" })}>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </Field>
              {p.kind === "string" && (
                <Field label="Longest text (bytes)" hint={`Empty means ${limits.default_max_len}.`} error={errors[`${at}.max_len`]}>
                  <NumberInput value={p.max_len} onChange={(max_len) => set({ max_len })} />
                </Field>
              )}
              {p.kind === "int" && (
                <>
                  <Field label="Lowest" error={errors[`${at}.min`]}><NumberInput value={p.min} onChange={(min) => set({ min })} /></Field>
                  <Field label="Highest" error={errors[`${at}.max`]}><NumberInput value={p.max} onChange={(max) => set({ max })} /></Field>
                </>
              )}
            </div>
            {p.kind === "enum" && (
              <Field label="Choices" required hint="One per line." error={errors[`${at}.enum_values`]}>
                <textarea className={inputCls} rows={4} value={(p.enum_values ?? []).join("\n")} onChange={(e) => set({ enum_values: e.target.value.split("\n") })} />
              </Field>
            )}
            {!readOnly && <Button type="button" variant="danger" className="min-h-11 w-full sm:min-h-0 sm:w-auto" aria-label={`Remove parameter ${p.name || i + 1}`} onClick={() => onRemove(i)}>Remove</Button>}
          </div>
        );
      })}
      {!readOnly && (
        <Button type="button" variant="secondary" className="min-h-11 w-full sm:min-h-0 sm:w-auto" disabled={full} title={full ? `An action can have ${limits.max_params} parameters` : undefined} onClick={onAdd}>
          + Add parameter
        </Button>
      )}
    </section>
  );
}
