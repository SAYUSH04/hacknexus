import Link from "next/link";
import { ArrowRight, Award, ClipboardCheck, Gavel, QrCode, UsersRound, FileCode2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listPublicHackathons } from "@/services/hackathons";
import { HackathonCard } from "@/components/public/HackathonCard";

const FEATURES = [
  { icon: ClipboardCheck, title: "Registration that scales", body: "Approvals, capacity limits and an automatic waitlist that promotes people when seats free up." },
  { icon: UsersRound, title: "Teams without spreadsheets", body: "Invites, size limits, leadership hand-off and a board for teams looking for members." },
  { icon: FileCode2, title: "Submissions with history", body: "Drafts, final submissions, edits until the deadline and a version for every save." },
  { icon: Gavel, title: "Fair, weighted judging", body: "Per-event criteria and weights, balanced judge assignment and live progress tracking." },
  { icon: QrCode, title: "QR check-in", body: "Each participant gets a personal code. Volunteers scan, verify and track re-entry." },
  { icon: Award, title: "Verifiable certificates", body: "PDF certificates with a unique ID that anyone can verify, without exposing private data." },
];

export default async function HomePage() {
  const events = (await listPublicHackathons()).filter((h) => h.endsAt > new Date()).slice(0, 3);
  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div className="bg-grid absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-20 sm:px-6 sm:pt-28">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-brand">The hackathon operating system</p>
          <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Run the whole hackathon.<br />
            <span className="text-muted">Not a pile of forms.</span>
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-2">
            HackNexus takes an event from the first sign-up to the last certificate: registration, teams, submissions, judging, check-in and results, with every role in one place.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/hackathons">Browse hackathons <ArrowRight /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/register">Create an account</Link></Button>
          </div>
        </div>
      </section>

      {events.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
          <div className="mb-6 flex items-end justify-between">
            <h2 className="text-xl font-semibold tracking-tight">Happening soon</h2>
            <Link href="/hackathons" className="text-sm text-muted hover:text-ink">All hackathons →</Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((h) => <HackathonCard key={h.id} h={h} />)}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <h2 className="max-w-xl text-xl font-semibold tracking-tight">Everything organisers, participants, judges and volunteers need</h2>
        <div className="mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-surface p-6">
              <f.icon className="size-5 text-brand" />
              <h3 className="mt-4 font-medium">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
