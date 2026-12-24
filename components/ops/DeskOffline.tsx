"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, isUnreachable } from "@/lib/client";
import { ROSTER_PREFIX } from "@/lib/device-store";

/** One person on the list the desk keeps on this phone. `key` is a fingerprint of their pass. */
export type RosterEntry = { registrationId: string; key: string; status: string; name: string; team: string | null; isInside: boolean };
type Roster = { at: string; people: RosterEntry[] };
type Move = "CHECK_IN" | "CHECK_OUT";
/** A check-in made without a connection. Older ones may have no type: the server then toggles. */
export type Queued = { code?: string; registrationId?: string; name?: string; type?: Move; at: string; error?: string };

/** Longer than this and the queue at the door grows: carry on from the saved list instead. */
export const DESK_TIMEOUT_MS = 8000;
const ROSTER_EVERY_MS = 120_000;

const read = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ } };

/** Same fingerprint as passKey() in services/desk.ts. */
async function passKey(raw: string) {
  const code = raw.trim().replace(/^hnx:/, "");
  if (!globalThis.crypto?.subtle) return null;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

function useDesk(hackathonId: string) {
  const queueKey = `hnx-offline-scans:${hackathonId}`;
  const rosterKey = ROSTER_PREFIX + hackathonId;
  const [queue, setQueue] = useState<Queued[]>([]);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const running = useRef(false);

  const saveQueue = useCallback((change: (q: Queued[]) => Queued[]) => {
    // From storage, not from state: a second tab may have added scans.
    const next = change(read<Queued[]>(queueKey) ?? []);
    write(queueKey, next);
    setQueue(next);
  }, [queueKey]);

  const refreshRoster = useCallback(async () => {
    try {
      const { people } = await api<{ people: RosterEntry[] }>(`/api/hackathons/${hackathonId}/desk/roster`, { timeoutMs: 15_000 });
      const next = { at: new Date().toISOString(), people };
      write(rosterKey, next);
      setRoster(next);
    } catch { /* the last list stays */ }
  }, [hackathonId, rosterKey]);

  const sync = useCallback(async () => {
    if (running.current || !navigator.onLine) return;
    const pending = (read<Queued[]>(queueKey) ?? []).filter((q) => !q.error);
    if (!pending.length) return;
    running.current = true;
    setSyncing(true);
    let sent = 0;
    for (const item of pending) {
      const same = (q: Queued) => q.at === item.at && q.code === item.code && q.registrationId === item.registrationId;
      try {
        const move = { type: item.type, scannedAt: item.at };
        await (item.registrationId
          ? api(`/api/hackathons/${hackathonId}/desk/check-in`, { body: { registrationId: item.registrationId, ...move }, timeoutMs: 20_000 })
          : api(`/api/hackathons/${hackathonId}/attendance`, { body: { code: item.code, ...move }, timeoutMs: 20_000 }));
        saveQueue((q) => q.filter((x) => !same(x)));
        sent++;
      } catch (e) {
        if (isUnreachable(e)) break; // still no connection: keep the rest for the next try
        const already = item.type && (e as Error & { details?: { code?: string } }).details?.code === "ALREADY";
        // Already in (or out), which is what the volunteer wanted: nothing left to check.
        saveQueue((q) => (already ? q.filter((x) => !same(x)) : q.map((x) => (same(x) ? { ...x, error: (e as Error).message } : x))));
        if (already) sent++;
      }
    }
    running.current = false;
    setSyncing(false);
    if (sent) {
      toast.success(`Synced ${sent} offline scan${sent === 1 ? "" : "s"}`);
      refreshRoster();
    }
  }, [hackathonId, queueKey, refreshRoster, saveQueue]);

  useEffect(() => {
    queueMicrotask(() => {
      setQueue(read<Queued[]>(queueKey) ?? []);
      setRoster(read<Roster>(rosterKey));
      setOnline(navigator.onLine);
      sync();
      refreshRoster();
    });
    const up = () => { setOnline(true); sync(); refreshRoster(); };
    const down = () => setOnline(false);
    // Wi-Fi without internet never says "online" again, so keep trying as well.
    const t = setInterval(() => { if (document.visibilityState === "visible") { sync(); refreshRoster(); } }, ROSTER_EVERY_MS);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { clearInterval(t); window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, [queueKey, rosterKey, sync, refreshRoster]);

  /** The saved list, with the check-ins that are still waiting to be sent. */
  const people = useMemo(() => {
    if (!roster) return null;
    const moved = new Map(queue.filter((q) => q.registrationId && q.type && !q.error).map((q) => [q.registrationId, q.type === "CHECK_IN"]));
    return roster.people.map((p) => (moved.has(p.registrationId) ? { ...p, isInside: moved.get(p.registrationId)! } : p));
  }, [roster, queue]);

  const findPass = useCallback(async (raw: string) => {
    const key = await passKey(raw);
    return people?.find((p) => p.key === key) ?? null;
  }, [people]);

  const add = useCallback((item: Omit<Queued, "at">) => saveQueue((q) => [...q, { ...item, at: new Date().toISOString() }]), [saveQueue]);
  const dismiss = useCallback((i: number) => saveQueue((q) => q.filter((_, j) => j !== i)), [saveQueue]);

  return { queue, online, syncing, sync, add, dismiss, people, savedAt: roster?.at ?? null, findPass };
}

const Desk = createContext<ReturnType<typeof useDesk> | null>(null);

/** Shared by the scanner and the search box, so both see the same saved list and waiting check-ins. */
export function DeskOffline({ hackathonId, children }: { hackathonId: string; children: React.ReactNode }) {
  return <Desk value={useDesk(hackathonId)}>{children}</Desk>;
}

export function useDeskOffline() {
  const desk = useContext(Desk);
  if (!desk) throw new Error("useDeskOffline needs <DeskOffline> around it.");
  return desk;
}
