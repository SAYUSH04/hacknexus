import QRCode from "qrcode";
import { TICKET, ticketInfo, ticketQr, type TicketEvent } from "@/lib/ticket";
import { cn } from "@/lib/utils";

const EDGE = `1.5px solid ${TICKET.frame}`;

/** Bites a round notch out of the two corners where the ticket would tear. */
const notched = (at: "top" | "bottom") => {
  const bite = (side: string) => `radial-gradient(circle 11px at ${side} ${at}, #0000 10.5px, #000 11px)`;
  const mask = `${bite("left")}, ${bite("right")}`;
  return { WebkitMask: mask, mask, maskComposite: "intersect", WebkitMaskComposite: "source-in" } as React.CSSProperties;
};

/** The notch's own outline, drawn just inside the bite. */
function Notches({ at }: { at: "top" | "bottom" }) {
  return (["left", "right"] as const).map((side) => (
    <span key={side} aria-hidden className="pointer-events-none absolute size-[25px] rounded-full" style={{ [side]: -14, [at]: -12.5, border: EDGE }} />
  ));
}

function Fact({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="font-pixel text-[11px] uppercase tracking-wide" style={{ color: TICKET.muted }}>{label}</dt>
      <dd className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/**
 * One person's entry pass, drawn as a ticket with a tear-off stub for the QR code.
 * lib/passes-pdf.ts draws the same ticket for email: change both together.
 */
export async function EntryTicket({ event, name, team, code, className }: { event: TicketEvent; name: string; team?: string | null; code: string; className?: string }) {
  const info = ticketInfo(event);
  const svg = await QRCode.toString(ticketQr(code), { type: "svg", margin: 0, color: { dark: "#000000", light: "#ffffff" } });
  return (
    <article
      aria-label={`Entry pass for ${name}`}
      className={cn("mx-auto w-full max-w-[320px] text-left", className)}
      style={{ color: TICKET.ink, filter: `drop-shadow(4px 4px 0 ${TICKET.shade})` }}
    >
      <div className="relative overflow-hidden rounded-t-2xl" style={{ background: TICKET.paper, border: EDGE, borderBottom: 0, ...notched("bottom") }}>
        <div className="px-4 pb-3 pt-3" style={{ background: TICKET.header, borderBottom: EDGE }}>
          <div className="flex items-center justify-between gap-2 font-pixel">
            <span className="text-[13px] uppercase" style={{ color: TICKET.frame }}>Entry pass</span>
            <span className="rounded-full px-2 py-0.5 text-[11px] uppercase" style={{ background: TICKET.accent, border: `1.2px solid ${TICKET.frame}` }}>Admit one</span>
          </div>
          <p className="mt-2 font-display text-[26px] font-extrabold leading-[1.08] tracking-tight [overflow-wrap:anywhere]">{info.event}</p>
        </div>
        <div aria-hidden className="flex h-[9px]" style={{ borderBottom: EDGE }}>
          {TICKET.band.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}
        </div>
        <div className="px-4 pb-5 pt-3">
          <p className="font-pixel text-[11px] uppercase tracking-wide" style={{ color: TICKET.muted }}>Participant</p>
          <p className="font-display text-[21px] font-extrabold leading-tight [overflow-wrap:anywhere]">{name}</p>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
            {team && <Fact label="Team" className="col-span-2">{team}</Fact>}
            <Fact label="Date">{info.date}</Fact>
            <Fact label="Time">{info.time}</Fact>
            {info.venue && <Fact label="Venue" className="col-span-2">{info.venue}</Fact>}
          </dl>
        </div>
        <Notches at="bottom" />
      </div>
      <div className="relative overflow-hidden rounded-b-2xl" style={{ background: TICKET.paper, border: EDGE, borderTop: 0, ...notched("top") }}>
        <div aria-hidden className="mx-[17px]" style={{ borderTop: `1.5px dashed ${TICKET.line}` }} />
        {/* Black on plain white with a clear margin all round, so the scanner reads it. */}
        <div className="mx-auto w-full max-w-[252px] px-4 pt-5 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="px-3 pb-4 pt-3 text-center font-mono text-[11px] font-semibold [overflow-wrap:anywhere]">{code}</p>
        <Notches at="top" />
      </div>
    </article>
  );
}
