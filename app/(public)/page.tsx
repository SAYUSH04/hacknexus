import Link from "next/link";
import { ArrowRight, Award, ClipboardCheck, Gavel, QrCode, UsersRound, FileCode2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listPublicHackathons } from "@/services/hackathons";
import { HackathonCard } from "@/components/public/HackathonCard";
import { Mascot } from "@/components/common/mascot";
import { Eyebrow, PixelIcon, Starburst, Sticker, Window, type Pastel } from "@/components/common/retro";

const FEATURES: { icon: typeof Award; title: string; body: string; tone: Pastel }[] = [
  { icon: ClipboardCheck, tone: "periwinkle", title: "Registration that scales", body: "Approvals, capacity limits and an automatic waitlist that promotes people when seats free up." },
  { icon: UsersRound, tone: "pink", title: "Teams without spreadsheets", body: "Invites, size limits, leadership hand-off and suggested teammates for people still looking." },
  { icon: FileCode2, tone: "mint", title: "Submissions with history", body: "Drafts, final submissions, edits until the deadline and a version for every save." },
  { icon: Gavel, tone: "butter", title: "Fair, weighted judging", body: "Per-event criteria and weights, balanced judge assignment and live progress tracking." },
  { icon: QrCode, tone: "peach", title: "QR check-in, even offline", body: "Each participant gets a personal code. Volunteers scan, verify and sync when back online." },
  { icon: Award, tone: "lime", title: "Verifiable certificates", body: "PDF certificates with a unique ID that anyone can verify, without exposing private data." },
];

const TILE = {
  periwinkle: "bg-brand-pastel", pink: "bg-pink", mint: "bg-mint", butter: "bg-butter", peach: "bg-peach", lime: "bg-lime", sky: "bg-sky", lilac: "bg-lilac",
} as const;

export default async function HomePage() {
  const events = (await listPublicHackathons()).filter((h) => h.endsAt > new Date()).slice(0, 3);
  return (
    <>
      <section className="relative overflow-hidden border-b-[1.5px] border-frame/15">
        <p aria-hidden className="text-outline pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 select-none whitespace-nowrap font-display text-[clamp(120px,20vw,280px)] font-extrabold leading-none">
          HACKATHON
        </p>
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-24 pt-16 sm:px-6 sm:pt-24 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <Eyebrow>the hackathon operating system</Eyebrow>
            <h1 className="mt-5 text-[44px] leading-[0.98] sm:text-[68px]">
              Run the whole{" "}
              <span className="relative inline-block">
                <span className="absolute inset-x-[-6px] bottom-1 top-[45%] -z-0 -rotate-1 rounded-md bg-lime" aria-hidden />
                <span className="relative">hackathon.</span>
              </span>
              <br />
              <span className="text-brand">Not a pile of forms.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-2">
              HackNexus takes an event from the first sign-up to the last certificate: registration, teams, submissions, judging, check-in and results, with every role in one place.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/hackathons">Browse hackathons <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="/register">Create an account</Link></Button>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:mr-0">
            <Starburst tone="butter" className="absolute -right-1 -top-16 z-10 size-28 sm:-right-8 rotate-12 text-[17px]">48h<br />build!</Starburst>
            <Window title="START.EXE" tone="periwinkle" bodyClassName="space-y-4 p-6">
              <div className="flex items-center justify-between font-pixel text-[13px] text-muted">
                <span>loading teams...</span>
                <span>86%</span>
              </div>
              <div className="h-4 rounded-[3px] border-[1.5px] border-frame/60 p-[2px]">
                <div className="h-full w-[86%] bg-[repeating-linear-gradient(90deg,#9fabf2_0_9px,transparent_9px_12px)]" />
              </div>
              <ul className="space-y-2.5 pt-2 text-sm">
                {[["Registrations approved", "mint"], ["Teams formed", "pink"], ["Projects submitted", "butter"], ["Judging live", "peach"]].map(([label, tone]) => (
                  <li key={label} className="flex items-center gap-3 rounded-md border border-line bg-canvas px-3 py-2">
                    <span className={`grid size-6 place-items-center rounded-[5px] border border-frame/60 ${TILE[tone as Pastel]}`}>
                      <PixelIcon name="check" className="size-4" />
                    </span>
                    <span className="font-medium">{label}</span>
                    <span className="ml-auto font-pixel text-[12px] text-success">ok</span>
                  </li>
                ))}
              </ul>
            </Window>
            <Sticker tone="pink" tilt={-6} className="absolute -bottom-5 -left-3">made for hackers ♥</Sticker>
            <Mascot mood="wave" className="absolute -bottom-10 -right-4 z-10 size-28 sm:-right-10" title="Nexi, the HackNexus mascot" />
          </div>
        </div>
      </section>

      {events.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
          <div className="mb-6 flex items-end justify-between">
            <h2 className="text-3xl">Happening soon</h2>
            <Link href="/hackathons" className="font-pixel text-[13px] text-brand hover:text-ink">all_hackathons →</Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((h) => <HackathonCard key={h.id} h={h} />)}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="max-w-xl text-3xl leading-tight">Everything organisers, participants, judges and volunteers need</h2>
          <Sticker tone="mint" tilt={3}>6 modules, 1 app</Sticker>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-lg border-[1.5px] border-frame/85 bg-surface p-6 shadow-card transition-transform hover:-translate-y-0.5">
              <span className={`grid size-10 place-items-center rounded-md border-[1.5px] border-frame ${TILE[f.tone]}`}>
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
