import type { ScanStatus } from "../api";

/** Why a file cannot be downloaded, or null when it can. */
export function scanBlock(status: ScanStatus | undefined): string | null {
  if (status === "pending") return "Checking for malware";
  if (status === "infected") return "Malware found, download blocked";
  if (status === "failed") return "Could not be checked for malware, download blocked";
  return null;
}

/** Poll while a file is being checked, so the link appears without a reload. */
export const scanPoll = (files: { scan_status?: ScanStatus }[] | undefined) =>
  Array.isArray(files) && files.some((f) => f.scan_status === "pending") ? 15_000 : false;
