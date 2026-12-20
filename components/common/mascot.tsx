import { cn } from "@/lib/utils";

/**
 * Nexi, the HackNexus mascot: a little desktop computer with a pixel face, a
 * lime antenna (the same dot as the logo) and stubby legs. Drawn in theme
 * colours, so it follows light and dark mode.
 */
export type MascotMood = "wave" | "cheer" | "sleep" | "think" | "oops" | "work";

const INK = "var(--color-frame)";
const FACE = "var(--color-ink)";

function Eyes({ mood }: { mood: MascotMood }) {
  if (mood === "sleep") {
    return (
      <g fill={FACE}>
        <rect x="44" y="52" width="10" height="3" />
        <rect x="66" y="52" width="10" height="3" />
      </g>
    );
  }
  if (mood === "oops") {
    // Pixel X eyes.
    const x = (cx: number) => (
      <g key={cx} fill={FACE}>
        {[-4, 0, 4].map((d) => <rect key={`a${d}`} x={cx + d - 1.5} y={50 + d - 1.5} width="3" height="3" />)}
        {[-4, 4].map((d) => <rect key={`b${d}`} x={cx + d - 1.5} y={50 - d - 1.5} width="3" height="3" />)}
      </g>
    );
    return <>{x(49)}{x(71)}</>;
  }
  if (mood === "cheer") {
    // Happy ^ ^ eyes.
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
  const look = mood === "think" ? 3 : mood === "work" ? 0 : 0;
  return (
    <g fill={FACE}>
      <rect x={44 + look} y="46" width="8" height="10" rx="1" />
      <rect x={68 + look} y="46" width="8" height="10" rx="1" />
      <rect x={46 + look} y="48" width="3" height="3" fill="var(--color-surface)" />
      <rect x={70 + look} y="48" width="3" height="3" fill="var(--color-surface)" />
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

function Arms({ mood }: { mood: MascotMood }) {
  const arm = { fill: "none", stroke: INK, strokeWidth: 4, strokeLinecap: "round" as const };
  const hand = (cx: number, cy: number) => <circle cx={cx} cy={cy} r="4.5" fill="var(--color-brand-pastel)" stroke={INK} strokeWidth="2.5" />;
  switch (mood) {
    case "wave":
      return (<><path d="M24 70 q-10 4 -12 14" {...arm} />{hand(12, 85)}<path d="M96 62 q10 -6 12 -20" {...arm} className="hnx-wave" />{hand(108, 41)}</>);
    case "cheer":
      return (<><path d="M24 60 q-10 -8 -10 -22" {...arm} />{hand(14, 37)}<path d="M96 60 q10 -8 10 -22" {...arm} />{hand(106, 37)}</>);
    case "think":
      return (<><path d="M24 70 q-10 4 -12 14" {...arm} />{hand(12, 85)}<path d="M96 74 q8 2 4 -8 q-3 -6 -12 -4" {...arm} />{hand(88, 62)}</>);
    case "work":
      return (<><path d="M24 74 q-6 6 0 12" {...arm} />{hand(26, 88)}<path d="M96 74 q6 6 0 12" {...arm} />{hand(94, 88)}</>);
    default:
      return (<><path d="M24 70 q-10 4 -12 14" {...arm} />{hand(12, 85)}<path d="M96 70 q10 4 12 14" {...arm} />{hand(108, 85)}</>);
  }
}

function Extras({ mood }: { mood: MascotMood }) {
  if (mood === "sleep") {
    return <text x="92" y="24" fontFamily="var(--font-pixel)" fontSize="14" fill={FACE}>z<tspan x="101" y="14" fontSize="10">z</tspan></text>;
  }
  if (mood === "think") return <text x="96" y="22" fontFamily="var(--font-pixel)" fontSize="18" fill="var(--color-brand)">?</text>;
  if (mood === "cheer") {
    const spark = (x: number, y: number, c: string) => <path key={`${x}${y}`} d={`M${x} ${y - 6} L${x + 1.6} ${y - 1.6} L${x + 6} ${y} L${x + 1.6} ${y + 1.6} L${x} ${y + 6} L${x - 1.6} ${y + 1.6} L${x - 6} ${y} L${x - 1.6} ${y - 1.6}Z`} fill={c} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />;
    return <>{spark(14, 18, "var(--color-butter)")}{spark(104, 14, "var(--color-pink)")}{spark(110, 64, "var(--color-mint)")}</>;
  }
  if (mood === "work") {
    // A tiny keyboard in front.
    return (
      <g>
        <rect x="30" y="88" width="60" height="12" rx="3" fill="var(--color-surface)" stroke={INK} strokeWidth="2.5" />
        {[36, 44, 52, 60, 68, 76].map((x) => <rect key={x} x={x} y="92" width="5" height="4" rx="1" fill="var(--color-line-strong)" />)}
      </g>
    );
  }
  return null;
}

export function Mascot({ mood = "wave", className, title }: { mood?: MascotMood; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={cn("size-24 overflow-visible", className)} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {/* Antenna with the logo's lime dot */}
      <path d="M60 22 V10" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="8" r="5.5" fill="var(--color-lime)" stroke={INK} strokeWidth="2.5" className={mood === "sleep" ? undefined : "hnx-blip"} />
      {/* Legs */}
      <path d="M48 96 v10 h-6" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M72 96 v10 h6" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <Arms mood={mood} />
      {/* Soft offset shadow, then the body */}
      <rect x="27" y="27" width="72" height="72" rx="16" fill="var(--color-shade)" />
      <rect x="23" y="23" width="72" height="72" rx="16" fill="var(--color-brand-pastel)" stroke={INK} strokeWidth="3" />
      {/* Screen */}
      <rect x="33" y="33" width="52" height="44" rx="9" fill="var(--color-surface)" stroke={INK} strokeWidth="2.5" />
      <g transform="translate(-1 0)">
        <Eyes mood={mood} />
        <Mouth mood={mood} />
      </g>
      {/* Cheeks */}
      {mood !== "oops" && (
        <>
          <ellipse cx="40" cy="64" rx="4" ry="2.5" fill="var(--color-pink)" />
          <ellipse cx="78" cy="64" rx="4" ry="2.5" fill="var(--color-pink)" />
        </>
      )}
      {/* Power light and vents on the chin */}
      <circle cx="80" cy="86" r="2.5" fill={mood === "sleep" ? "var(--color-line-strong)" : "var(--color-lime)"} stroke={INK} strokeWidth="1.5" />
      <rect x="36" y="84" width="14" height="2.5" rx="1" fill={INK} opacity="0.5" />
      <rect x="36" y="88" width="10" height="2.5" rx="1" fill={INK} opacity="0.5" />
      <Extras mood={mood} />
    </svg>
  );
}
