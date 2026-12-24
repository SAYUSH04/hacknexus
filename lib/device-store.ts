"use client";

/** What HackNexus keeps in this browser between visits. Signing out clears all of it. */

/**
 * Work someone hasn't saved yet, kept on this device so a dropped connection,
 * a dead battery or a closed tab doesn't lose it.
 */
const PREFIX = "hnx-draft:";

export function readDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** False when the browser wouldn't store it (private mode, storage full), so the page doesn't promise otherwise. */
export function writeDraft(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function dropDraft(key: string) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* nothing was stored */ }
}

function dropByPrefix(prefix: string) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k);
  } catch { /* storage blocked */ }
}
export const dropAllDrafts = () => dropByPrefix(PREFIX);

/** The desk's saved list of people (see components/ops/DeskOffline.tsx). */
export const ROSTER_PREFIX = "hnx-desk:";
export const dropRosters = () => dropByPrefix(ROSTER_PREFIX);
