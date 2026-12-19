import { api } from "../api";
import type { DevicePsa, RmmContext } from "./types";

/** GET through the PSA proxy; undefined params are left out. */
export function rmmGet<T>(path: string, params?: Record<string, string | undefined>): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== "") q.set(k, v);
  const qs = q.toString();
  return api<T>(`/rmm/proxy/${path}${qs ? `?${qs}` : ""}`);
}

/** POST through the PSA proxy; no body is sent when body is undefined. */
export function rmmPost<T>(path: string, body?: unknown): Promise<T> {
  return api<T>(`/rmm/proxy/${path}`, { method: "POST", json: body });
}

/** DELETE through the PSA proxy. */
export function rmmDelete<T>(path: string): Promise<T> {
  return api<T>(`/rmm/proxy/${path}`, { method: "DELETE" });
}

/** PUT raw bytes (the signed catalog envelope) through the PSA proxy. */
export function rmmPutBytes<T>(path: string, data: Blob): Promise<T> {
  return api<T>(`/rmm/proxy/${path}`, {
    method: "PUT",
    body: data,
    headers: { "Content-Type": "application/octet-stream" },
  });
}

export const getRmmContext = () => api<RmmContext>("/rmm/context");
export const getDevicePsa = (deviceId: string) => api<DevicePsa>(`/rmm/devices/${encodeURIComponent(deviceId)}/psa`);
