"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Nexi, the HackNexus mascot: a chunky little desktop computer with a pixel
 * face, a lime antenna (the logo's dot) and stubby legs. Drawn in theme
 * colours with light, shade and an extruded side, so it reads as a small 3D
 * toy and follows light and dark mode.
 *
 * Interactive by default: the eyes follow the pointer, it tilts towards the
 * pointer when close, blinks now and then, and a tap makes it hop, cheer and
 * say something. Motion is skipped for people who prefer reduced motion.
 */
export type MascotMood = "wave" | "cheer" | "sleep" | "think" | "oops" | "work";

const INK = "var(--color-frame)";
const FACE = "var(--color-ink)";

const LINES: Record<MascotMood, string[]> = {
  wave: ["Hi there!", "Ready to build?", "Ship it! 🚀", "You've got this.", "Hydrate 💧"],
  cheer: ["Woohoo! 🎉", "Legendary.", "GG!", "Confetti time!"],
  work: ["Compiling…", "Beep boop.", "Almost there…", "One more commit."],
  think: ["Hmm… nothing here yet.", "Fresh start!", "Waiting for magic ✨"],
  sleep: ["Zzz… no Wi-Fi.", "Wake me when we're online.", "Saving power 🔋"],
  oops: ["404: page went for snacks.", "That link is a bug, not a feature.", "Let's go back home."],
};

function Eyes({ mood, look, blink }: { mood: MascotMood; look: { x: number; y: number }; blink: boolean }) {
  if (mood === "sleep" || blink) {
    return (
      <g fill={FACE}>
        <rect x="44" y="52" width="10" height="3" rx="1" />
        <rect x="66" y="52" width="10" height="3" rx="1" />
      </g>
    );
  }
  if (mood === "oops") {
    const x = (cx: number) => (
      <g key={cx} fill={FACE}>
        {[-4, 0, 4].map((d) => <rect key={`a${d}`} x={cx + d - 1.5} y={50 + d - 1.5} width="3" height="3" />)}
        {[-4, 4].map((d) => <rect key={`b${d}`} x={cx + d - 1.5} y={50 - d - 1.5} width="3" height="3" />)}
      </g>
    );
    return <>{x(49)}{x(71)}</>;
  }
  if (mood === "cheer") {
    const caret = (cx: number) => (
      <g key={cx} fill={FACE}>
        <rect x={cx - 6} y={52} width="3" height="3" />
        <rect x={cx - 3} y={49} width="3" height="3" />
        <rect x={cx} y={49} width="3" height="3" />
        <rect x={cx + 3} y={52} width="3" height="3" />
      </g>
    );
    return <>{caret(49)}{caret(71)}</>;
  }
  const lx = mood === "think" ? 3 + look.x * 0.5 : look.x;
  const ly = mood === "think" ? -2 : look.y;
  return (
    <g fill={FACE} style={{ transform: `translate(${lx}px, ${ly}px)`, transition: "transform 120ms ease-out" }}>
      <rect x="44" y="46" width="8" height="10" rx="1.5" />
      <rect x="68" y="46" width="8" height="10" rx="1.5" />
      <rect x="46" y="48" width="3" height="3" fill="var(--color-surface)" />
      <rect x="70" y="48" width="3" height="3" fill="var(--color-surface)" />
    </g>
  );
}

function Mouth({ mood }: { mood: MascotMood }) {
  if (mood === "oops") return <path d="M52 66 q8 -6 16 0" fill="none" stroke={FACE} strokeWidth="3" strokeLinecap="round" />;
  if (mood === "sleep") return <ellipse cx="60" cy="65" rx="3" ry="2.5" fill={FACE} />;
  if (mood === "think") return <rect x="55" y="64" width="10" height="3" rx="1.5" fill={FACE} />;
  if (mood === "cheer") return <path d="M50 61 h20 q0 9 -10 9 q-10 0 -10 -9z" fill={FACE} />;
  return <path d="M52 62 q8 7 16 0" fill="none" stroke={FACE} strokeWidth="3" strokeLinecap="round" />;
}

function Arms({ mood, handFill }: { mood: MascotMood; handFill: string }) {
  const arm = { fill: "none", stroke: INK, strokeWidth: 4, strokeLinecap: "round" as const };
  const hand = (cx: number, cy: number) => <circle cx={cx} cy={cy} r="4.5" fill={handFill} stroke={INK} strokeWidth="2.5" />;
  switch (mood) {
    case "wave":
      return (<><path d="M24 70 q-10 4 -12 14" {...arm} />{hand(12, 85)}<g className="hnx-wave"><path d="M96 62 q10 -6 12 -20" {...arm} />{hand(108, 41)}</g></>);
    case "cheer":
      return (<><path d="M24 60 q-10 -8 -10 -22" {...arm} />{hand(14, 37)}<path d="M96 60 q10 -8 10 -22" {...arm} />{hand(106, 37)}</>);
    case "think":
      return (<><path d="M24 70 q-10 4 -12 14" {...arm} />{hand(12, 85)}<path d="M100 74 q8 2 4 -8 q-3 -6 -12 -4" {...arm} />{hand(92, 62)}</>);
    case "work":
      return (<><path d="M24 74 q-6 6 0 12" {...arm} />{hand(26, 88)}<path d="M100 74 q6 6 0 12" {...arm} />{hand(98, 88)}</>);
    default:
      return (<><path d="M24 70 q-10 4 -12 14" {...arm} />{hand(12, 85)}<path d="M100 70 q10 4 12 14" {...arm} />{hand(112, 85)}</>);
  }
}

function Extras({ mood }: { mood: MascotMood }) {
  if (mood === "sleep") return <text x="94" y="22" fontFamily="var(--font-pixel)" fontSize="14" fill={FACE}>z<tspan x="103" y="12" fontSize="10">z</tspan></text>;
  if (mood === "think") return <text x="98" y="20" fontFamily="var(--font-pixel)" fontSize="18" fill="var(--color-brand)">?</text>;
  if (mood === "cheer") {
    const spark = (x: number, y: number, c: string) => <path key={`${x}${y}`} d={`M${x} ${y - 6} L${x + 1.6} ${y - 1.6} L${x + 6} ${y} L${x + 1.6} ${y + 1.6} L${x} ${y + 6} L${x - 1.6} ${y + 1.6} L${x - 6} ${y} L${x - 1.6} ${y - 1.6}Z`} fill={c} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" className="hnx-twinkle" />;
    return <>{spark(14, 18, "var(--color-butter)")}{spark(106, 12, "var(--color-pink)")}{spark(114, 60, "var(--color-mint)")}</>;
  }
  if (mood === "work") {
    return (
      <g>
        <path d="M30 100 l4 -4 h60 l-4 4z" fill="var(--color-line-strong)" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        <rect x="30" y="100" width="60" height="9" rx="2" fill="var(--color-surface)" stroke={INK} strokeWidth="2.5" />
        {[36, 44, 52, 60, 68, 76].map((x) => <rect key={x} x={x} y="102.5" width="5" height="4" rx="1" fill="var(--color-line-strong)" />)}
      </g>
    );
  }
  return null;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Mascot({
  mood = "wave",
  className,
  title,
  interactive = true,
  onTap,
  bounce,
}: {
  mood?: MascotMood;
  className?: string;
  title?: string;
  interactive?: boolean;
  /** Replaces the built-in tap reaction (used by the page guide, which has its own bubble). */
  onTap?: () => void;
  /** Change this number to make Nexi hop from outside. */
  bounce?: number;
}) {
  const id = useId().replace(/:/g, "");
  const root = useRef<HTMLSpanElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const [reaction, setReaction] = useState<{ mood: MascotMood; line: string; key: number } | null>(null);
  const shown = reaction?.mood ?? mood;

  // Eyes follow the pointer; the body tilts towards it when it's close.
  useEffect(() => {
    if (!interactive || prefersReducedMotion()) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = root.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.width === 0) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const dist = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, dist / 160);
        setLook({ x: (dx / dist) * 3.2 * reach, y: (dy / dist) * 2.4 * reach });
        const near = Math.max(0, 1 - dist / Math.max(260, r.width * 2.5));
        setTilt({ x: (-dy / dist) * 14 * near, y: (dx / dist) * 18 * near });
      });
    };
    const onLeave = () => { setLook({ x: 0, y: 0 }); setTilt({ x: 0, y: 0 }); };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [interactive]);

  // Blink every few seconds.
  useEffect(() => {
    if (!interactive || mood === "sleep" || prefersReducedMotion()) return;
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 140);
        schedule();
      }, 2600 + Math.random() * 3200);
    };
    schedule();
    return () => clearTimeout(t);
  }, [interactive, mood]);

  // Reactions fade back to the resting mood.
  useEffect(() => {
    if (!reaction) return;
    const t = setTimeout(() => setReaction(null), 2200);
    return () => clearTimeout(t);
  }, [reaction]);

  // A hop requested from outside (the guide reacting to something).
  useEffect(() => {
    if (!bounce) return;
    const t = setTimeout(() => setReaction({ mood, line: "", key: bounce }), 0);
    return () => clearTimeout(t);
  }, [bounce, mood]);

  const poke = useCallback(() => {
    if (onTap) {
      onTap();
      setReaction({ mood, line: "", key: Date.now() });
      return;
    }
    const pool = LINES[mood];
    const line = pool[Math.floor(Math.random() * pool.length)];
    const react: MascotMood = mood === "sleep" || mood === "oops" ? mood : mood === "think" ? "think" : "cheer";
    setReaction({ mood: react, line, key: Date.now() });
  }, [mood, onTap]);

  const body = `${id}-body`, side = `${id}-side`, glass = `${id}-glass`, hand = `${id}-hand`;

  const svg = (
    <svg viewBox="0 0 124 124" className="size-full overflow-visible" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--color-brand-soft)" />
          <stop offset="0.55" stopColor="var(--color-brand-pastel)" />
          <stop offset="1" stopColor="color-mix(in srgb, var(--color-brand-pastel) 78%, var(--color-frame))" />
        </linearGradient>
        <linearGradient id={side} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="color-mix(in srgb, var(--color-brand-pastel) 62%, var(--color-frame))" />
          <stop offset="1" stopColor="color-mix(in srgb, var(--color-brand-pastel) 45%, var(--color-frame))" />
        </linearGradient>
        <radialGradient id={glass} cx="0.3" cy="0.25" r="0.9">
          <stop offset="0" stopColor="var(--color-surface)" />
          <stop offset="1" stopColor="color-mix(in srgb, var(--color-surface) 82%, var(--color-brand-pastel))" />
        </radialGradient>
        <radialGradient id={hand} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="var(--color-brand-soft)" />
          <stop offset="1" stopColor="var(--color-brand-pastel)" />
        </radialGradient>
      </defs>

      {/* Ground shadow */}
      <ellipse cx="62" cy="112" rx="30" ry="4.5" fill="var(--color-frame)" opacity="0.16" className="hnx-mascot-shadow" />

      {/* Antenna with the logo's lime dot */}
      <path d="M60 22 V10" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="8" r="5.5" fill="var(--color-lime)" stroke={INK} strokeWidth="2.5" className={shown === "sleep" ? undefined : "hnx-blip"} />
      <circle cx="58.2" cy="6.2" r="1.6" fill="#fff" opacity="0.8" />

      {/* Legs */}
      <path d="M48 98 v10 h-6" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M74 98 v10 h6" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />

      <Arms mood={shown} handFill={`url(#${hand})`} />

      {/* Extruded depth: right side and bottom faces */}
      <path d="M95 31 L101 27 Q105 27 105 33 L105 85 Q105 99 93 101 L87 101 L95 95z" fill={`url(#${side})`} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M31 95 L27 101 L87 101 L95 95z" fill="color-mix(in srgb, var(--color-brand-pastel) 55%, var(--color-frame))" stroke={INK} strokeWidth="3" strokeLinejoin="round" />

      {/* Front face */}
      <rect x="23" y="23" width="72" height="72" rx="16" fill={`url(#${body})`} stroke={INK} strokeWidth="3" />
      {/* Top-left highlight */}
      <path d="M30 40 Q30 30 40 30 L66 30" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="3.5" strokeLinecap="round" />

      {/* Screen: inset bezel + glass */}
      <rect x="31" y="31" width="56" height="48" rx="11" fill="color-mix(in srgb, var(--color-brand-pastel) 55%, var(--color-frame))" />
      <rect x="33" y="33" width="52" height="44" rx="9" fill={`url(#${glass})`} stroke={INK} strokeWidth="2.5" />
      <g transform="translate(-1 0)">
        <Eyes mood={shown} look={look} blink={blink} />
        <Mouth mood={shown} />
      </g>
      {shown !== "oops" && (
        <>
          <ellipse cx="40" cy="64" rx="4" ry="2.5" fill="var(--color-pink)" />
          <ellipse cx="78" cy="64" rx="4" ry="2.5" fill="var(--color-pink)" />
        </>
      )}
      {/* Glass glare */}
      <path d="M38 38 L50 38 L40 50z" fill="#fff" opacity="0.35" />

      {/* Power light and vents */}
      <circle cx="80" cy="87" r="2.6" fill={shown === "sleep" ? "var(--color-line-strong)" : "var(--color-lime)"} stroke={INK} strokeWidth="1.5" />
      <rect x="35" y="85" width="14" height="2.5" rx="1" fill={INK} opacity="0.45" />
      <rect x="35" y="89" width="10" height="2.5" rx="1" fill={INK} opacity="0.45" />
      <Extras mood={shown} />
    </svg>
  );

  if (!interactive) return <span className={cn("inline-block size-24", className)}>{svg}</span>;

  return (
    <span ref={root} className={cn("relative inline-block size-24 [perspective:420px]", className)}>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); poke(); }}
        aria-label={title ? `${title}. Tap Nexi` : "Tap Nexi, the HackNexus mascot"}
        data-nexi=""
        className="block size-full rounded-[28%] focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        <span
          key={reaction?.key ?? 0}
          className={cn("hnx-mascot block size-full", reaction && "hnx-hop")}
          style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`, transformStyle: "preserve-3d" }}
        >
          {svg}
        </span>
      </button>
      {reaction?.line && (
        <span role="status" className="hnx-pop pointer-events-none absolute -top-3 left-1/2 z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border-[1.5px] border-frame bg-surface px-2.5 py-1 font-pixel text-[13px] leading-tight text-ink shadow-[2px_2px_0_var(--color-shade)]">
          {reaction.line}
          <span className="absolute -bottom-[7px] left-1/2 size-3 -translate-x-1/2 rotate-45 border-b-[1.5px] border-r-[1.5px] border-frame bg-surface" />
        </span>
      )}
    </span>
  );
}
