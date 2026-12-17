import { useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";

type Value = string | number | boolean;
// Inline defaults like { mine: false } infer literal types; widen them so any value can be set.
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : T[K] extends number ? number : boolean };

// C3: filter values live in the URL. Values equal to their default are left out of the URL, values
// are parsed by the type of their default, and params this hook does not own are left untouched.
// set() replaces the history entry unless { replace: false } is passed.
export default function useUrlState<T extends Record<string, Value>>(
  defaults: T,
): [Widen<T>, (partial: Partial<Widen<T>>, opts?: { replace?: boolean }) => void, () => void] {
  const [params, setParams] = useSearchParams();
  // The first defaults win, so callers may pass an inline object literal.
  const defs = useRef(defaults).current;

  const values = useMemo(() => {
    const out: Record<string, Value> = { ...defs };
    for (const [k, d] of Object.entries(defs)) {
      const raw = params.get(k);
      if (raw === null) continue;
      if (typeof d === "number") {
        const n = Number(raw);
        if (raw.trim() !== "" && Number.isFinite(n)) out[k] = n;
      } else if (typeof d === "boolean") {
        out[k] = raw === "true" || raw === "1";
      } else {
        out[k] = raw;
      }
    }
    return out as Widen<T>;
  }, [params, defs]);

  const set = useCallback(
    (partial: Partial<Widen<T>>, opts?: { replace?: boolean }) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(partial)) {
            if (v === undefined || v === defs[k]) next.delete(k);
            else next.set(k, String(v));
          }
          return next;
        },
        { replace: opts?.replace ?? true },
      );
    },
    [setParams, defs],
  );

  const reset = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const k of Object.keys(defs)) next.delete(k);
        return next;
      },
      { replace: true },
    );
  }, [setParams, defs]);

  return [values, set, reset];
}
