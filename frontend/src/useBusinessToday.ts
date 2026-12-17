import { useQuery } from "@tanstack/react-query";
import { api, type AppSettings } from "./api";
import { isoDateIn } from "./format";

/** Today in the business time zone (Settings), which is the date the server uses for billing.
 * Until settings load it falls back to the browser's date. */
export default function useBusinessToday(): string {
  const q = useQuery({ queryKey: ["lookup", "settings"], queryFn: () => api<AppSettings>("/settings"), staleTime: 5 * 60_000 });
  return isoDateIn(q.data?.timezone);
}
