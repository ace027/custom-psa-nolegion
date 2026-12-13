import { useEffect, useState } from "react";

/** App shell breakpoint: the bottom tab bar shows under 768 px. */
export const PHONE = 767;
/** Narrower layouts (Timesheet, Expenses) switch under 640 px. */
export const NARROW = 639;

/** True at or under `maxWidth` px. jsdom has no matchMedia, so tests get the desktop layout. */
export default function usePhone(maxWidth = PHONE) {
  const q = `(max-width: ${maxWidth}px)`;
  const [phone, setPhone] = useState(() => !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return phone;
}
