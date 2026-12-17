import { DragEvent, useId, useRef, useState } from "react";
import { Button } from "../ui";

// A button plus a drop zone for one file. Wrong type or size is refused with a message and the
// current value is kept. On touch devices the label offers the camera: the phone's own picker shows
// "take photo" for image accept types, so the capture attribute is not set (it would hide the file
// choice on Android).

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

// Same rules as the <input accept> attribute: ".pdf", "image/*" or "application/pdf".
function accepts(file: File, accept: string): boolean {
  const tokens = accept.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((t) =>
    t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t,
  );
}

const isCoarse = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

export default function FilePicker({
  accept,
  maxBytes,
  value,
  onChange,
  label = "Add receipt photo or file",
}: {
  accept: string;
  maxBytes: number;
  value: File | null;
  onChange: (file: File | null) => void;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const errorId = useId();
  const text = isCoarse() ? "Take photo or choose file" : label;

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!accepts(file, accept)) {
      setError(`${file.name} is not an accepted file type (${accept}).`);
      return;
    }
    if (file.size > maxBytes) {
      setError(`${file.name} is too large (${fmtBytes(file.size)}). The limit is ${fmtBytes(maxBytes)}.`);
      return;
    }
    setError("");
    onChange(file);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    pick(e.dataTransfer.files[0]);
  };

  return (
    <div className="space-y-2 text-sm">
      {value ? (
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-surface px-3 py-2">
          <span className="min-w-0 truncate font-medium" title={value.name}>{value.name}</span>
          <span className="shrink-0 text-slate-500">{fmtBytes(value.size)}</span>
          <Button type="button" variant="secondary" className="ml-auto" onClick={() => onChange(null)}>
            Remove
          </Button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-4 sm:flex-row ${over ? "border-blue-500 bg-blue-50" : "border-slate-300"}`}
        >
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 w-full sm:min-h-0 sm:w-auto"
            aria-describedby={error ? errorId : undefined}
            onClick={() => input.current?.click()}
          >
            {text}
          </Button>
          <span className="hidden text-slate-500 sm:inline">or drop it here (up to {fmtBytes(maxBytes)})</span>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        data-testid="file-input"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = ""; // so choosing the same file again still fires change
        }}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
