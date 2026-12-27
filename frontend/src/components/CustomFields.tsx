import { CustomFieldDef } from "../api";
import { Field, inputCls } from "../ui";

export type FieldDef = Pick<CustomFieldDef, "id" | "name" | "field_type" | "options" | "required">;
export type FieldValues = Record<string, unknown>;

/** The control for one custom field. Extra props (Field's aria attributes) go on the control. */
export function CustomFieldInput({ def: d, value: v, onChange, ...rest }: {
  def: FieldDef;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  if (d.field_type === "checkbox") return <input {...rest} type="checkbox" checked={v === true} onChange={(e) => onChange(e.target.checked)} />;
  if (d.field_type === "dropdown")
    return (
      <select {...rest} className={inputCls} value={String(v ?? "")} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {d.options?.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  return (
    <input
      {...rest}
      className={inputCls}
      type={d.field_type === "number" ? "number" : d.field_type === "date" ? "date" : "text"}
      step="any"
      value={String(v ?? "")}
      onChange={(e) => onChange(d.field_type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value)}
    />
  );
}

/** What is wrong with a required field's value, or undefined. Mirrors the server's rule. */
export function fieldError(d: FieldDef, value: unknown): string | undefined {
  if (!d.required) return undefined;
  if (d.field_type === "checkbox") return value === true ? undefined : "This must be ticked.";
  return String(value ?? "").trim() ? undefined : "This is required.";
}

/** Every field of the chosen ticket type, for a new-ticket form. */
export function CustomFieldInputs({ defs, values, onChange, showErrors }: {
  defs: FieldDef[];
  values: FieldValues;
  onChange: (values: FieldValues) => void;
  showErrors: boolean;
}) {
  return (
    <>
      {defs.map((d) => (
        <Field key={d.id} label={d.name} required={d.required} error={showErrors && fieldError(d, values[d.id])}>
          <CustomFieldInput def={d} value={values[d.id]} onChange={(v) => onChange({ ...values, [d.id]: v })} />
        </Field>
      ))}
    </>
  );
}
