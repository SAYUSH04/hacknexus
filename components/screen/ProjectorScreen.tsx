"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Expand, Megaphone, Siren, WifiOff } from "lucide-react";
import { PixelIcon, Starburst, Sticker, Window } from "@/components/common/retro";
import { Mascot } from "@/components/common/mascot";
import { cn } from "@/lib/utils";
import { Problems } from "./Problems";

type Ranked = { position: number; place: number; title: string; team: string; track: string | null; score: number; award: string | null };
type Problem = { id: string; number: number; title: string; description: string; track: string | null };
type Data = {
  serverTime: string;
  event: { title: string; tagline: string | null; slug: string; location: string | null };
  mode: "auto" | "message" | "problems" | "results";
  problems: Problem[];
  message: string | null;
  countdown: { label: string; target: string | null };
  stats: { teams: number; submitted: number; checkedIn: number };
  announcements: { id: string; title: string; body: string; urgent: boolean; createdAt: string }[];
  urgent: { id: string; title: string; body: string } | null;
  reveal: { total: number; revealed: Ranked[]; provisional: boolean; done: boolean };
  updatedAt: string;
};

const POLL_MS = 3000;

// The clock and "5 min ago" labels only render in the browser, so the server's
// HTML never disagrees with the first client render.
const noop = () => () => {};
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

function useNow(offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), 250);
    return () => clearInterval(t);
  }, [offset]);
  return now;
}

function split(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

const pad = (n: number) => String(n).padStart(2, "0");

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString();
}

export function ProjectorScreen({ slug, displayKey, initial }: { slug: string; displayKey: string | null; initial: Data }) {
  const [data, setData] = useState<Data>(initial);
  const [offset, setOffset] = useState(() => new Date(initial.serverTime).getTime() - Date.now());
  const [online, setOnline] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [idle, setIdle] = useState(false);
  const now = useNow(offset);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hydrated = useHydrated();

  const load = useCallback(async () => {
    try {
      const qs = displayKey ? `?k=${encodeURIComponent(displayKey)}` : "";
      const res = await fetch(`/api/screen/${encodeURIComponent(slug)}${qs}`, { cache: "no-store" });
      if (res.status === 404) return setInvalid(true);
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as Data;
      setOffset(new Date(next.serverTime).getTime() - Date.now());
      setData(next);
      setOnline(true);
    } catch {
      setOnline(false); // keep showing the last good data
    }
  }, [slug, displayKey]);

  useEffect(() => {
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // Hide the cursor and controls when nobody is touching the mouse.
  useEffect(() => {
    const wake = () => {
      setIdle(false);
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => setIdle(true), 3000);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", wake);
      clearTimeout(idleTimer.current);
    };
  }, []);

  if (invalid) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-grid">
        <Window title="screen.exe" tone="peach" className="w-[min(90vw,640px)]">
          <p className="px-8 py-10 text-center text-[clamp(18px,2vw,28px)] font-semibold">This screen link was turned off. Open the new link from the Projector tab.</p>
        </Window>
      </main>
    );
  }

  const clock = hydrated ? new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--:--";

  return (
    <main className={cn("relative flex h-screen flex-col overflow-hidden bg-canvas bg-grid p-[2.2vw] text-ink", idle && "cursor-none")}>
      {/* Decorations */}
      <Starburst tone="pink" points={16} className="pointer-events-none absolute -bottom-[9vw] -left-[7vw] size-[16vw] opacity-60 animate-spin-slow" />
      <Starburst tone="butter" points={12} className="pointer-events-none absolute -right-[4vw] top-[30vh] size-[10vw] opacity-60 animate-spin-slow" />

      <header className="relative z-10 mb-[1.6vw] flex items-center justify-between gap-6 rounded-lg border-[2px] border-frame bg-brand-pastel px-[1.4vw] py-[0.7vw] shadow-[0.35vw_0.35vw_0_var(--color-frame)]">
        <div className="flex min-w-0 items-center gap-[1vw]">
          <PixelIcon name="star" className="size-[2vw] shrink-0" />
          <div className="min-w-0">
            <p className="truncate font-display text-[clamp(20px,2.2vw,48px)] font-extrabold leading-tight tracking-tight">{data.event.title}</p>
            {data.event.tagline && <p className="truncate text-[clamp(12px,1.05vw,22px)] text-ink-2">{data.event.tagline}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-[1vw]">
          {!online && <span className="flex items-center gap-1.5 rounded-full border-[1.5px] border-frame bg-butter px-3 py-1 font-pixel text-[clamp(11px,0.9vw,18px)]"><WifiOff className="size-[1.1vw] min-w-3" /> reconnecting</span>}
          <span className="rounded-md border-[1.5px] border-frame bg-surface px-[0.8vw] py-[0.2vw] font-pixel text-[clamp(16px,1.8vw,40px)] tabular">{clock}</span>
          <span className="flex items-center gap-1.5 rounded-full border-[1.5px] border-frame bg-lime px-[0.8vw] py-[0.25vw] font-pixel text-[clamp(12px,1vw,22px)]">
            <span className="size-[0.6vw] min-h-2 min-w-2 animate-blink rounded-full bg-danger" /> LIVE
          </span>
        </div>
      </header>

      <div className="relative z-10 min-h-0 flex-1">
        {data.mode === "results" ? <Results data={data} /> : data.mode === "problems" && data.problems?.length ? <Problems key={data.problems.map((p) => p.id).join()} problems={data.problems} /> : data.mode === "message" && data.message ? <Message text={data.message} /> : <Auto data={data} now={now} hydrated={hydrated} />}
      </div>

      <footer className="relative z-10 mt-[1.2vw] flex items-center justify-between font-pixel text-[clamp(11px,0.95vw,20px)] text-muted">
        <span>{data.event.location ?? "hacknexus"}</span>
        <span>Hackathon ID: <span className="text-ink">{data.event.slug}</span></span>
      </footer>

      {data.urgent && <UrgentTakeover urgent={data.urgent} />}

      <button
        onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
        className={cn("absolute bottom-4 right-4 z-50 flex items-center gap-2 rounded-md border-[1.5px] border-frame bg-surface px-3 py-2 text-sm font-semibold shadow-[3px_3px_0_var(--color-shade)] transition-opacity", idle ? "pointer-events-none opacity-0" : "opacity-100")}
      >
        <Expand className="size-4" /> Full screen
      </button>
    </main>
  );
}

function Auto({ data, now, hydrated }: { data: Data; now: number; hydrated: boolean }) {
  const target = data.countdown.target ? new Date(data.countdown.target).getTime() : null;
  const left = target ? target - now : 0;
  const t = split(left);
  const urgentSoon = target !== null && left > 0 && left < 30 * 60_000;
  const units = [
    ...(t.d > 0 ? [{ v: String(t.d), l: t.d === 1 ? "day" : "days", tone: "bg-lilac" }] : []),
    { v: pad(t.h), l: "hours", tone: "bg-sky" },
    { v: pad(t.m), l: "minutes", tone: "bg-lime" },
    { v: pad(t.s), l: "seconds", tone: urgentSoon ? "bg-peach" : "bg-pink" },
  ];
  return (
    <div className="grid h-full grid-cols-[1.55fr_1fr] gap-[1.6vw]">
      <Window title="countdown.exe" tone={urgentSoon ? "peach" : "lime"} className="flex flex-col shadow-[0.4vw_0.4vw_0_var(--color-frame)]" bodyClassName="flex flex-1 flex-col justify-center px-[3vw] py-[2vw]">
        <p className="font-pixel text-[clamp(18px,2.1vw,46px)] text-brand-ink">&gt; {data.countdown.label}</p>
        {!hydrated ? (
          <div className="mt-[1.4vw] h-[clamp(60px,10vw,260px)]" />
        ) : target && left > 0 ? (
          <div className="mt-[1.4vw] flex items-end gap-[1.1vw]">
            {units.map((u, i) => (
              <div key={u.l} className="flex items-end gap-[1.1vw]">
                {i > 0 && <span className="pb-[3.2vw] font-pixel text-[4vw] leading-none text-frame/50">:</span>}
                <div className="text-center">
                  <span className={cn("block min-w-[1.25em] rounded-xl border-[2px] border-frame px-[0.12em] font-pixel leading-[1.05] tabular shadow-[0.3vw_0.3vw_0_var(--color-frame)]", units.length > 3 ? "text-[clamp(40px,6.4vw,170px)]" : "text-[clamp(48px,8.6vw,220px)]", u.tone)}>{u.v}</span>
                  <span className="mt-[0.6vw] block font-pixel text-[clamp(12px,1.1vw,24px)] uppercase tracking-widest text-muted">{u.l}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-[1.2vw] font-display text-[clamp(40px,6.5vw,160px)] font-extrabold leading-none tracking-tight">{target ? "Time's up!" : data.countdown.label === "Results are out" ? "🏆 Congrats, everyone!" : "Hang tight ✦"}</p>
        )}
        <div className="mt-[2.4vw] grid grid-cols-3 gap-[1vw]">
          {[
            { n: data.stats.checkedIn, l: "checked in", tone: "bg-mint" },
            { n: data.stats.teams, l: "teams", tone: "bg-sky" },
            { n: data.stats.submitted, l: "projects submitted", tone: "bg-butter" },
          ].map((s) => (
            <div key={s.l} className={cn("rounded-lg border-[1.5px] border-frame px-[1.2vw] py-[0.8vw]", s.tone)}>
              <p className="font-display text-[clamp(24px,3.2vw,72px)] font-extrabold leading-none tabular">{s.n}</p>
              <p className="mt-1 text-[clamp(12px,1.05vw,22px)] text-ink-2">{s.l}</p>
            </div>
          ))}
        </div>
      </Window>

      <Window title="announcements.txt" tone="periwinkle" className="flex min-h-0 flex-col shadow-[0.4vw_0.4vw_0_var(--color-frame)]" bodyClassName="min-h-0 flex-1 overflow-hidden">
        {data.announcements.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-muted">
            <Megaphone className="size-[3vw]" />
            <p className="text-[clamp(14px,1.3vw,28px)]">Announcements show up here the moment they&apos;re posted.</p>
          </div>
        ) : (
          <ul className="divide-y-[1.5px] divide-frame/15">
            {data.announcements.map((a, i) => (
              <li key={a.id} className={cn("px-[1.4vw] py-[1.1vw]", i === 0 && "bg-lime-soft")}>
                <div className="flex items-center gap-2 font-pixel text-[clamp(11px,0.95vw,20px)] text-muted">
                  {a.urgent && <span className="rounded border border-danger/50 bg-danger-soft px-1.5 text-danger">URGENT</span>}
                  {i === 0 && !a.urgent && <span className="rounded border border-frame/40 bg-lime px-1.5 text-ink">NEW</span>}
                  {hydrated ? ago(a.createdAt, now) : ""}
                </div>
                <p className="mt-1 font-display text-[clamp(18px,1.75vw,38px)] font-bold leading-tight">{a.title}</p>
                <p className="mt-1 line-clamp-3 text-[clamp(13px,1.15vw,25px)] leading-snug text-ink-2">{a.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Window>
    </div>
  );
}

function Message({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center">
      <Window title="message.exe" tone="butter" className="w-[min(86vw,1500px)] shadow-[0.5vw_0.5vw_0_var(--color-frame)]">
        <p className="px-[4vw] py-[5vw] text-center font-display text-[clamp(36px,5.4vw,140px)] font-extrabold leading-[1.05] tracking-tight [overflow-wrap:anywhere]">{text}</p>
      </Window>
    </div>
  );
}

const PLACE_TONE = ["lime", "sky", "peach", "pink", "lilac", "mint", "butter"] as const;

function Results({ data }: { data: Data }) {
  const { revealed, total, provisional, done } = data.reveal;
  const hero = revealed[revealed.length - 1];

  if (!hero) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-[2vw] text-center">
        <Starburst tone="lime" points={18} className="size-[22vw] animate-spin-slow">
          <span className="block font-pixel text-[3.6vw] leading-none">TOP {total || "?"}</span>
        </Starburst>
        <p className="flex items-center gap-[1.5vw] font-display text-[clamp(40px,5.5vw,140px)] font-extrabold leading-none tracking-tight"><Mascot mood="think" interactive={false} className="size-[9vw]" />And the results are…</p>
        {provisional && <Sticker tone="peach" tilt={-2} className="text-[clamp(12px,1.1vw,22px)]">ranking from judges&apos; scores so far</Sticker>}
      </div>
    );
  }

  const tone = PLACE_TONE[(hero.place - 1) % PLACE_TONE.length];
  return (
    <div className="grid h-full grid-cols-[1.7fr_1fr] gap-[1.6vw]">
      <div key={`${hero.place}-${hero.title}`} className="hnx-pop relative flex items-center justify-center">
        {hero.place === 1 && done && <Confetti />}
        {hero.place === 1 && done && <Mascot mood="cheer" interactive={false} className="absolute -right-[1vw] -top-[2vw] z-30 size-[11vw]" />}
        <Window title={`${ordinal(hero.place).toLowerCase()}_place.exe`} tone={tone} className="relative w-full shadow-[0.5vw_0.5vw_0_var(--color-frame)]">
          <div className="flex items-center gap-[2.4vw] px-[3vw] py-[3.4vw]">
            <Starburst tone={tone} points={16} className="size-[15vw] shrink-0">
              <span className="font-display text-[6vw] font-extrabold leading-none">{hero.place}</span>
              <span className="mt-[0.2vw] block font-pixel text-[1.4vw] leading-none">{ordinal(hero.place).replace(/\d+/, "")}</span>
            </Starburst>
            <div className="min-w-0">
              {hero.award && <Sticker tone="butter" tilt={-3} className="mb-[1vw] text-[clamp(14px,1.4vw,30px)]">🏆 {hero.award}</Sticker>}
              <p className="font-display text-[clamp(40px,5vw,130px)] font-extrabold leading-[1.02] tracking-tight [overflow-wrap:anywhere]">{hero.title}</p>
              <p className="mt-[0.8vw] text-[clamp(18px,2vw,46px)] text-ink-2">by <span className="font-semibold text-ink">{hero.team}</span>{hero.track ? ` · ${hero.track}` : ""}</p>
              <p className="mt-[0.6vw] font-pixel text-[clamp(14px,1.4vw,30px)] text-muted">score {hero.score.toFixed(1)} / 100</p>
            </div>
          </div>
        </Window>
      </div>
      <Window title="leaderboard.txt" tone="periwinkle" className="flex min-h-0 flex-col self-center shadow-[0.4vw_0.4vw_0_var(--color-frame)]" bodyClassName="min-h-0">
        <ul className="divide-y-[1.5px] divide-frame/15">
          {Array.from({ length: total }, (_, position) => {
            const r = revealed.find((x) => x.position === position);
            return (
              <li key={position} className={cn("flex items-center gap-[1vw] px-[1.2vw] py-[0.8vw]", r === hero && "bg-lime-soft")}>
                <span className="w-[2.6vw] font-pixel text-[clamp(16px,1.6vw,36px)] text-brand-ink">#{r?.place ?? position + 1}</span>
                {r ? (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[clamp(16px,1.5vw,34px)] font-bold leading-tight">{r.title}</span>
                    <span className="block truncate text-[clamp(12px,1vw,22px)] text-muted">{r.team}</span>
                  </span>
                ) : (
                  <span className="flex-1 font-pixel text-[clamp(16px,1.5vw,34px)] tracking-[0.3em] text-faint">??????</span>
                )}
              </li>
            );
          })}
        </ul>
      </Window>
    </div>
  );
}

function Confetti() {
  const colors = ["var(--color-lime)", "var(--color-pink)", "var(--color-sky)", "var(--color-butter)", "var(--color-peach)", "var(--color-lilac)"];
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden>
      {Array.from({ length: 60 }, (_, i) => (
        <span
          key={i}
          className="hnx-confetti absolute top-[-4vh] block border border-frame"
          style={{
            left: `${(i * 37) % 100}%`,
            width: `${0.6 + (i % 3) * 0.3}vw`,
            height: `${0.6 + (i % 3) * 0.3}vw`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 12) * 0.35}s`,
            animationDuration: `${3.5 + (i % 5) * 0.6}s`,
          }}
        />
      ))}
    </div>
  );
}

function UrgentTakeover({ urgent }: { urgent: { title: string; body: string } }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-scrim/45 p-[4vw] backdrop-blur-sm">
      <div className="hnx-pop w-full max-w-[1500px] overflow-hidden rounded-2xl border-[3px] border-frame bg-surface shadow-[0.7vw_0.7vw_0_var(--color-frame)]">
        <div className="flex items-center gap-[0.8vw] border-b-[3px] border-frame bg-peach px-[1.6vw] py-[0.8vw] font-pixel text-[clamp(18px,1.8vw,40px)]">
          <Siren className="size-[2vw] animate-pulse" /> URGENT ANNOUNCEMENT
        </div>
        <div className="px-[3vw] py-[3vw]">
          <p className="font-display text-[clamp(40px,5.2vw,130px)] font-extrabold leading-[1.02] tracking-tight">{urgent.title}</p>
          <p className="mt-[1.4vw] whitespace-pre-line text-[clamp(20px,2.4vw,56px)] leading-snug text-ink-2">{urgent.body}</p>
        </div>
      </div>
    </div>
  );
}
