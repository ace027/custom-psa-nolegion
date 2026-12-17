import { ReactNode, useRef, useState } from "react";
import { Button, inputCls } from "../ui";
import { useToast } from "./Toast";

export interface RowAction {
  label: string;
  onClick: () => void;
}

/** A1: one settings list. Row = name, badges, one ⋯ menu (Rename, extra actions, Archive/Restore).
 *  Rename is inline (Edit → Save/Cancel); Archive shows an Undo toast; archived rows sit behind
 *  "Show archived (n)"; the last row is "+ Add …". `isArchived` and `getKey` are not in the A1
 *  sketch: the list needs to know which rows are archived, and names can repeat. */
export default function SettingsList<T>({
  items,
  getName,
  getKey = getName,
  isArchived = () => false,
  badges,
  onRename,
  onArchive,
  onRestore,
  onAdd,
  addLabel,
  extraActions,
}: {
  items: T[];
  getName: (t: T) => string;
  getKey?: (t: T) => string | number;
  isArchived?: (t: T) => boolean;
  badges?: (t: T) => ReactNode;
  onRename: (t: T, name: string) => void;
  onArchive: (t: T) => void;
  onRestore: (t: T) => void;
  onAdd: (name: string) => void;
  addLabel: string;
  extraActions?: (t: T) => RowAction[];
}) {
  const showToast = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<string | number | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<string | number | null>(null);
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const archived = items.filter(isArchived);
  const shown = showArchived ? items : items.filter((t) => !isArchived(t));

  const closeMenu = () => {
    setMenu(null);
    menuButton.current?.focus();
  };
  const saveRename = (t: T) => {
    const name = draft.trim();
    if (name && name !== getName(t)) onRename(t, name);
    setEditing(null);
  };
  const archive = (t: T) => {
    onArchive(t);
    showToast({ message: `Archived ${getName(t)}`, undo: () => onRestore(t) });
  };
  const item = "flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-slate-100";

  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {shown.map((t) => {
          const key = getKey(t);
          const name = getName(t);
          const gone = isArchived(t);
          const actions: RowAction[] = gone
            ? [{ label: "Restore", onClick: () => onRestore(t) }]
            : [{ label: "Rename", onClick: () => { setDraft(name); setEditing(key); } }, ...(extraActions?.(t) ?? []), { label: "Archive", onClick: () => archive(t) }];
          return (
            <li key={key} className="flex flex-wrap items-center gap-2 py-2">
              {editing === key ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveRename(t);
                  }}
                  onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                >
                  <input autoFocus aria-label={`Name of ${name}`} className={inputCls} value={draft} onChange={(e) => setDraft(e.target.value)} />
                  <Button type="submit" disabled={!draft.trim()}>Save</Button>
                  <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
                </form>
              ) : (
                <>
                  <span className={`min-w-0 flex-1 truncate text-sm ${gone ? "text-slate-500 line-through" : ""}`}>{name}</span>
                  {gone && <span className="text-xs text-slate-500">Archived</span>}
                  {badges?.(t)}
                  <div className="relative" onKeyDown={(e) => menu === key && e.key === "Escape" && closeMenu()}>
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={menu === key}
                      aria-label={`Actions for ${name}`}
                      onClick={(e) => {
                        menuButton.current = e.currentTarget;
                        setMenu(menu === key ? null : key);
                      }}
                      className="grid h-11 w-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-8 sm:w-8"
                    >
                      ⋯
                    </button>
                    {menu === key && (
                      <ul role="menu" aria-label={`Actions for ${name}`} className="absolute right-0 top-full z-20 w-40 rounded-lg border border-slate-200 bg-surface p-1 shadow-card">
                        {actions.map((a) => (
                          <li key={a.label} role="none">
                            <button
                              type="button"
                              role="menuitem"
                              className={item}
                              onClick={() => {
                                setMenu(null);
                                a.onClick();
                              }}
                            >
                              {a.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {adding ? (
          <AddRow
            label={addLabel}
            onAdd={(name) => {
              onAdd(name);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button type="button" className="min-h-11 text-sm font-medium text-blue-700 hover:underline sm:min-h-0" onClick={() => setAdding(true)}>
            + {addLabel}
          </button>
        )}
        {archived.length > 0 && (
          <button type="button" aria-pressed={showArchived} className="ml-auto min-h-11 text-sm text-slate-600 hover:underline sm:min-h-0" onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? "Hide archived" : `Show archived (${archived.length})`}
          </button>
        )}
      </div>
    </div>
  );
}

function AddRow({ label, onAdd, onCancel }: { label: string; onAdd: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onAdd(name.trim());
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <input autoFocus aria-label={label} placeholder="Name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" disabled={!name.trim()}>Add</Button>
      <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
    </form>
  );
}
