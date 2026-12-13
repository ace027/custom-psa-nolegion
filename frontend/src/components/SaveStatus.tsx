import { useEffect, useState } from "react";

export type SaveState = "idle" | "saving" | "saved" | "error";

// C6: small note beside an auto-saving field. The live region is always mounted so changes are announced.
export default function SaveStatus({ state, error }: { state: SaveState; error?: unknown }) {
  const [faded, setFaded] = useState(false);
  useEffect(() => {
    setFaded(false);
    if (state !== "saved") return;
    const t = setTimeout(() => setFaded(true), 2000);
    return () => clearTimeout(t);
  }, [state]);

  const reason = error instanceof Error ? error.message : error ? String(error) : "";
  let text = "";
  let cls = "text-slate-500";
  if (state === "saving") text = "Saving…";
  else if (state === "saved") {
    text = "Saved";
    cls = `text-green-800 transition-opacity duration-500 ${faded ? "opacity-0" : "opacity-100"}`;
  } else if (state === "error") {
    text = reason ? `Could not save: ${reason}` : "Could not save";
    cls = "text-red-700";
  }
  return (
    <span role="status" aria-live="polite" className={`text-xs ${cls}`}>
      {text}
    </span>
  );
}
