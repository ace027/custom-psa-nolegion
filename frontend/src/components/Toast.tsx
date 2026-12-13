import { ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";

// C5: one toast at a time, bottom of the screen, in a polite live region. With undo it offers an
// "Undo" button; it closes by itself after a few seconds.
export type ToastInput = { message: string; undo?: () => void };

const TOAST_MS = 6000;

// Outside a provider showToast does nothing, so components render in tests without one.
const ToastContext = createContext<(t: ToastInput) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const showToast = useCallback((t: ToastInput) => setToast({ ...t, id: Date.now() }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
        {toast && (
          <div
            key={toast.id}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-lg bg-slate-900 px-4 py-2.5 text-sm text-slate-50 shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="min-h-11 font-semibold text-slate-50 underline sm:min-h-0"
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                }}
              >
                Undo
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="min-h-11 px-1 text-slate-50 sm:min-h-0" onClick={() => setToast(null)}>
              ✕
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
