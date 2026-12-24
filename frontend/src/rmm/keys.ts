import { rmmGet } from "./api";

export interface RmmKey {
  cred_id: string;
  aaguid: string | null;
  created_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
}

/** The signed-in technician's active keys; removed ones are not listed. */
export const myKeysQuery = {
  queryKey: ["rmm", "my-keys"],
  queryFn: async () => (await rmmGet<{ items: RmmKey[] }>("technicians/me/credentials")).items.filter((k) => !k.revoked_at),
};

/** Keys have no name or model on the RMM, so the end of the id tells them apart. */
export const keyLabel = (k: RmmKey): string => `Key ending ${k.cred_id.slice(-4)}`;
