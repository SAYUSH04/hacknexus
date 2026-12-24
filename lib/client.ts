"use client";

/** fetch wrapper for our JSON route handlers. Throws an Error with the server's message. */
export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `Request failed (${res.status})`) as Error & { details?: unknown; status?: number };
    err.details = data.details;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

/** The server never answered: no connection, or one too weak to use. Anything it did answer has a status. */
export const isUnreachable = (e: unknown) => !(e as { status?: number }).status;

/** Convert a datetime-local value (local time) to an ISO string. */
export const localToIso = (v: string) => (v ? new Date(v).toISOString() : "");

/** Convert a Date/ISO into a datetime-local input value in the browser's time zone. */
export function isoToLocal(v: string | Date | null | undefined) {
  if (!v) return "";
  const d = new Date(v);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
