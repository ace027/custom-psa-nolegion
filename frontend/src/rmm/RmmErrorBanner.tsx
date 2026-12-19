import { useLocation } from "react-router-dom";
import { ApiError } from "../api";

/** The structured 409 body is carried as JSON in the ApiError message (api() stringifies non-string details). */
function parse(error: unknown): { code?: string; connect_url?: string; rmm?: unknown } | null {
  if (!(error instanceof ApiError)) return null;
  try {
    const v = JSON.parse(error.message);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** True when the error is one of the four RMM codes the banner explains. */
export function isRmmError(error: unknown): boolean {
  const code = parse(error)?.code;
  return code === "rmm_consent_required" || code === "rmm_not_configured" || code === "rmm_forbidden" || code === "rmm_unavailable";
}

export default function RmmErrorBanner({ error }: { error: unknown }) {
  const { pathname, search } = useLocation();
  const body = parse(error);
  if (!body || !isRmmError(error)) return null;
  const cls = "rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900";
  switch (body.code) {
    case "rmm_consent_required": {
      const sep = body.connect_url?.includes("?") ? "&" : "?";
      const href = `${body.connect_url ?? "/api/v1/auth/rmm/connect"}${sep}return_to=${encodeURIComponent(pathname + search)}`;
      return (
        <p role="alert" className={cls}>
          Connect your account to the RMM to see this page.{" "}
          <a className="font-medium text-blue-700 underline" href={href}>Connect your account to the RMM</a>
        </p>
      );
    }
    case "rmm_forbidden": {
      const why = typeof body.rmm === "string" ? body.rmm : body.rmm ? JSON.stringify(body.rmm) : "";
      return <p role="alert" className={cls}>The RMM refused this request.{why && ` ${why}`}</p>;
    }
    case "rmm_unavailable":
      return <p role="alert" className={cls}>The RMM is not reachable right now. Try again in a moment.</p>;
    default:
      return <p role="alert" className={cls}>The RMM is not set up yet. An admin can link it under Integrations.</p>;
  }
}
