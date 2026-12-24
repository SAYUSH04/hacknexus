"use client";

import { dropAllDrafts, dropRosters } from "@/lib/device-store";

/** Browser-side helpers for the service worker, push alerts and the page cache. */

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export const isIos = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array) {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

async function registration() {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

async function serverKey() {
  const res = await fetch("/api/push");
  if (!res.ok) throw new Error("Couldn't reach the server.");
  return b64ToBytes(((await res.json()) as { publicKey: string }).publicKey);
}

async function save(sub: PushSubscription) {
  const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't turn on alerts.");
}

/** Asks for permission (must run from a tap) and subscribes this device. */
export async function enablePush() {
  if (!pushSupported()) throw new Error(isIos() ? "On iPhone, add HackNexus to your Home Screen first, then turn on alerts from there." : "This browser can't receive alerts.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Alerts are blocked. Allow notifications for this site in your browser settings.");
  const reg = await registration();
  if (!reg) throw new Error("This browser can't receive alerts.");
  await navigator.serviceWorker.ready;
  const key = await serverKey();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await save(sub);
}

/** On each visit: keep the server's copy of this device's subscription current (and owned by whoever is signed in). */
export async function syncPush(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return false;
  try {
    const key = await serverKey();
    if (!sameKey(sub.options.applicationServerKey, key)) {
      await sub.unsubscribe();
      return false;
    }
    await save(sub);
    return true;
  } catch {
    return true; // offline: assume it's still fine
  }
}

/** Sign-out on a shared device: stop alerts for this account and drop cached pages. */
export async function clearDeviceData({ unsubscribe = true } = {}) {
  dropRosters();
  // Kept when a session merely ran out: the same person signs in again and carries on.
  if (unsubscribe) dropAllDrafts();
  try {
    if (!("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    if (unsubscribe) {
      const sub = await reg.pushManager?.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
    }
    (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "clear-user-data" });
    if ("caches" in window) await caches.delete("hnx-pages-v1");
  } catch {
    /* best effort */
  }
}
