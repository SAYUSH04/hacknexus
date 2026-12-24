"use client";

import { useEffect, useState } from "react";

function words(ms: number) {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `${Math.floor(minutes / 1440)} days`;
}

/** "2 h 14 min left, " counting down. Empty until the browser takes over, since the server's clock would differ. */
export function TimeLeft({ until }: { until: Date | string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    queueMicrotask(tick);
    const t = setInterval(tick, 20_000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? 0 : new Date(until).getTime() - now;
  if (left <= 0) return null;
  return <><b className={left < 3_600_000 ? "text-danger" : undefined}>{words(left)} left</b>, </>;
}
