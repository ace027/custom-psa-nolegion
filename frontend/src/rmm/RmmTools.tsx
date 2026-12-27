import { useState } from "react";
import { Button } from "../ui";
import ProcessesTool from "./ProcessesTool";
import RegistryTool from "./RegistryTool";
import ServicesTool from "./ServicesTool";
import { useToolsSession } from "./tools";

const TABS = [
  { key: "services", label: "Services", Tool: ServicesTool },
  { key: "processes", label: "Processes", Tool: ProcessesTool },
  { key: "registry", label: "Registry", Tool: RegistryTool },
] as const;

/** Live services, processes and registry of one device, over one session. */
export default function RmmTools({ wsBase, wsUrl, sessionId, onClose }: { wsBase: string; wsUrl: string; sessionId: string; onClose: () => void }) {
  const { status, changing, call, close } = useToolsSession(wsBase, wsUrl);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("services");
  const { Tool } = TABS.find((t) => t.key === tab)!;
  return (
    <section aria-label="Live tools" className="rounded-xl border border-slate-200 bg-surface p-3 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2 text-sm">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Live tools</h2>
          <p role="status" className={status.state === "ended" ? "text-red-700" : "text-slate-500"}>
            {status.state === "connecting" ? "Waiting for the device…" : status.state === "ready" ? "Connected. Changes take effect at once." : `Session ended: ${status.reason}`}
          </p>
          {status.state === "ended" && status.unsure && <p role="alert" className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">The device had not answered your last change. It may have been made: open the live tools again and check.</p>}
        </div>
        <Button type="button" variant="secondary" onClick={() => { close(); onClose(); }}>Close</Button>
      </div>
      {status.state === "ready" && (
        <>
          <div role="group" aria-label="Tool" className="mb-3 flex gap-1 border-b border-slate-200">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={tab === t.key}
                disabled={changing && tab !== t.key} // leaving would hide the answer
                title={changing && tab !== t.key ? "Wait for the device to answer your change" : undefined}
                onClick={() => setTab(t.key)}
                className={`min-h-11 rounded-t px-3 py-1.5 text-sm sm:min-h-0 ${tab === t.key ? "border-b-2 border-blue-600 font-medium" : "text-slate-600 enabled:hover:bg-slate-100 disabled:opacity-50"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Tool sessionId={sessionId} call={call} />
        </>
      )}
    </section>
  );
}
