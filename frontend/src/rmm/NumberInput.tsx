import { inputCls } from "../ui";

/** A whole-number field; null while it is empty. Extra props (aria-*) come from Field. */
export default function NumberInput({ value, onChange, ...rest }: { value: number | null | undefined; onChange: (n: number | null) => void }) {
  return (
    <input
      {...rest}
      type="number"
      step={1}
      className={inputCls}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
    />
  );
}
