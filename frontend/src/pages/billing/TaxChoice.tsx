import { useQuery } from "@tanstack/react-query";
import { OrgBilling, api } from "../../api";
import { clientApiPath } from "../../clientScope";
import { percent } from "../../money";
import { inputCls } from "../../ui";

export interface Tax { taxable: boolean; tax_as: "services" | "products" }
export const NO_TAX: Tax = { taxable: false, tax_as: "services" };

export const useTaxRates = (orgId: number | null) =>
  useQuery({ queryKey: ["org-billing", orgId], enabled: orgId !== null, queryFn: () => api<OrgBilling>(clientApiPath(orgId as number, "billing")) }).data;

/** The choice an existing line was saved with. */
export const taxOf = (line: { kind: string; tax_rate_bp: number }, rates?: OrgBilling): Tax => ({
  taxable: line.tax_rate_bp > 0,
  tax_as: line.kind === "product" || (line.tax_rate_bp > 0 && line.tax_rate_bp === rates?.product_tax_rate_bp) ? "products" : "services",
});

/** A Taxable tick box, or a choice of rate for a client who has a separate one for products. */
export default function TaxChoice({ value, onChange, rates, label, bare }: { value: Tax; onChange: (t: Tax) => void; rates?: OrgBilling; label: string; bare?: boolean }) {
  if (rates?.product_tax_rate_bp == null)
    return (
      <label className="flex min-h-9 items-center gap-1.5 whitespace-nowrap text-sm">
        <input type="checkbox" aria-label={label} checked={value.taxable} onChange={(e) => onChange({ ...value, taxable: e.target.checked })} />{!bare && " Taxable"}
      </label>
    );
  return (
    <select
      aria-label={label}
      className={`${inputCls} !w-auto`}
      value={value.taxable ? value.tax_as : ""}
      onChange={(e) => onChange(e.target.value ? { taxable: true, tax_as: e.target.value as Tax["tax_as"] } : { ...value, taxable: false })}
    >
      <option value="">No tax</option>
      <option value="services">Services {percent(rates.tax_rate_bp)}</option>
      <option value="products">Products {percent(rates.product_tax_rate_bp)}</option>
    </select>
  );
}

/** The same choice on a credit for one invoice: only the rates that invoice charged. */
export function InvoiceTaxChoice({ taxable, rate, onChange, rates, label }: { taxable: boolean; rate: number | null; onChange: (t: { taxable: boolean; tax_rate_bp: number | null }) => void; rates: number[]; label: string }) {
  if (rates.length === 0) return <span className="text-sm text-slate-500">No tax</span>;
  if (rates.length === 1)
    return (
      <label className="flex min-h-9 items-center gap-1.5 whitespace-nowrap text-sm">
        <input type="checkbox" aria-label={label} checked={taxable} onChange={(e) => onChange({ taxable: e.target.checked, tax_rate_bp: null })} />
      </label>
    );
  const known = rate !== null && rates.includes(rate);
  return (
    <select
      aria-label={label}
      className={`${inputCls} !w-auto`}
      value={!taxable ? "" : known ? rate : "choose"}
      onChange={(e) => onChange(e.target.value ? { taxable: true, tax_rate_bp: Number(e.target.value) } : { taxable: false, tax_rate_bp: null })}
    >
      {taxable && !known && <option value="choose" disabled>Choose a rate</option>}
      <option value="">No tax</option>
      {rates.map((bp) => <option key={bp} value={bp}>{percent(bp)}</option>)}
    </select>
  );
}
