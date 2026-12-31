import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, MapPin, Users, UsersRound, Trophy, Mail, ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getHackathonBySlug } from "@/services/hackathons";
import { getMyRegistration, lastPhone } from "@/services/registrations";
import { publicAnnouncements } from "@/services/operations";
import { PhaseBadge, StatusBadge } from "@/components/common/status";
import { DateTime, RelativeTime } from "@/components/common/date-time";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/misc";
import { RegisterDialog, SignInToRegister } from "@/components/public/RegisterPanel";
import { getPhase, isRegistrationOpen } from "@/lib/phase";
import { humanize, percent, fileHref } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { aiEnabled } from "@/lib/ai";
import { extras } from "@/lib/features";
import { readQuestions } from "@/lib/registration-questions";
import { listFaq, listSchedule } from "@/services/schedule";
import { eventSponsors } from "@/services/sponsors";
import { ScheduleTimeline } from "@/components/schedule/ScheduleTimeline";
import { SponsorShowcase } from "@/components/sponsors/SponsorShowcase";
import { AskAssistant } from "@/components/assistant/AskAssistant";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const h = await prisma.hackathon.findUnique({ where: { slug }, select: { title: true, tagline: true, status: true } });
  if (!h || h.status === "DRAFT") return { title: "Hackathon" };
  return { title: h.title, description: h.tagline ?? undefined };
}

export default async function HackathonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const h = await getHackathonBySlug(slug, user);
  if (!h) notFound();

  const [registration, announcements, seatsTaken, schedule, faqs, sponsors] = await Promise.all([
    user ? getMyRegistration(user.id, h.id) : null,
    publicAnnouncements(h.id),
    prisma.registration.count({ where: { hackathonId: h.id, status: { in: ["APPROVED", "PENDING"] } } }),
    listSchedule(h.id),
    listFaq(h.id),
    eventSponsors(h.id),
  ]);
  const phase = getPhase(h);
  const open = isRegistrationOpen(h);
  const full = h.maxParticipants != null && seatsTaken >= h.maxParticipants;
  const phone = open && user?.role === "PARTICIPANT" ? await lastPhone(user.id) : null;
  const banner = fileHref(h.bannerUrl);
  const registered = registration && registration.status !== "CANCELLED";

  const timeline = [
    { label: "Registration opens", at: h.registrationOpensAt },
    { label: "Registration closes", at: h.registrationClosesAt },
    { label: "Hacking starts", at: h.startsAt },
    { label: "Submissions due", at: h.submissionDeadline },
    { label: "Event ends", at: h.endsAt },
  ];

  return (
    <>
      <section className="relative overflow-hidden border-b-[1.5px] border-frame/15 bg-[linear-gradient(135deg,#e3e7ff_0%,#efe5fb_50%,#e2f5ea_100%)] dark:bg-[linear-gradient(135deg,#232a72_0%,#382370_50%,#134a48_100%)]">
        {banner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={banner} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15 mix-blend-multiply" />
        )}
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6">
          {h.status === "DRAFT" && <p className="mb-4 inline-block rounded border border-frame/40 bg-butter px-2 py-0.5 text-xs font-medium text-ink">Draft preview, only admins can see this page</p>}
          <PhaseBadge hackathon={h} />
          <h1 className="mt-4 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-6xl">{h.title}</h1>
          {h.tagline && <p className="mt-3 max-w-2xl text-lg text-ink-2">{h.tagline}</p>}
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-sm font-medium text-ink-2">
            <span className="flex items-center gap-2"><CalendarClock className="size-4" /><DateTime value={h.startsAt} /> → <DateTime value={h.endsAt} /></span>
            <span className="flex items-center gap-2"><MapPin className="size-4" />{h.mode === "ONLINE" ? "Online" : `${h.location ?? ""}${h.mode === "HYBRID" ? " · Hybrid" : ""}`}</span>
            <span className="flex items-center gap-2"><UsersRound className="size-4" />Teams of {h.minTeamSize === h.maxTeamSize ? h.maxTeamSize : `${h.minTeamSize}–${h.maxTeamSize}`}</span>
          </div>
        </div>
      </section>

      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-12">
          <section>
            <h2 className="mb-3 text-lg font-bold">About</h2>
            <div className="prose-plain text-[15px] text-ink-2">{h.description}</div>
          </section>

          {h.tracks.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold">Tracks</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {h.tracks.map((t) => (
                  <div key={t.id} className="rounded-lg border border-line bg-surface p-4">
                    <p className="font-medium">{t.name}</p>
                    {t.description && <p className="mt-1 text-sm text-muted">{t.description}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {h.problemStatements.length > 0 && (
            <section id="problem-statements" className="scroll-mt-20">
              <h2 className="mb-3 text-lg font-bold">Problem statements</h2>
              <ol className="space-y-3">
                {h.problemStatements.map((p, i) => (
                  <li key={p.id} className="rounded-lg border border-line bg-surface p-4">
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <span className="font-mono">PS-{String(i + 1).padStart(2, "0")}</span>
                      {p.track && <span>· {p.track.name}</span>}
                    </div>
                    <p className="mt-1 font-medium">{p.title}</p>
                    <p className="prose-plain mt-1 text-sm text-muted">{p.description}</p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {h.prizes && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Trophy className="size-5 text-brand" />Prizes</h2>
              <div className="prose-plain rounded-lg border border-line bg-surface p-5 text-sm text-ink-2">{h.prizes}</div>
            </section>
          )}

          <SponsorShowcase sponsors={sponsors} />

          {schedule.length > 0 && (
            <section>
              <h2 className="mb-1 text-lg font-bold">Schedule</h2>
              <p className="mb-4 text-[13px] text-muted">Times are shown in your time zone.</p>
              <ScheduleTimeline items={schedule} />
            </section>
          )}

          {h.rules && (
            <section>
              <h2 className="mb-3 text-lg font-bold">Rules and guidelines</h2>
              <div className="prose-plain rounded-lg border border-line bg-surface p-5 text-sm text-ink-2">{h.rules}</div>
            </section>
          )}

          {h.criteria.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold">How projects are judged</h2>
              <div className="overflow-hidden rounded-lg border border-line bg-surface">
                {h.criteria.map((c) => {
                  const total = h.criteria.reduce((s, x) => s + x.weight, 0);
                  return (
                    <div key={c.id} className="flex items-center gap-4 border-b border-line px-4 py-3 last:border-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{c.name}</p>
                        {c.description && <p className="text-xs text-muted">{c.description}</p>}
                      </div>
                      <div className="w-28">
                        <Progress value={percent(c.weight, total)} />
                      </div>
                      <span className="w-10 text-right text-sm tabular text-muted">{percent(c.weight, total)}%</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(faqs.length > 0 || extras.assistant) && <section>
            <h2 className="mb-3 text-lg font-bold">Questions</h2>
            {faqs.length > 0 && (
              <div className="mb-4 divide-y divide-line rounded-lg border border-line bg-surface">
                {faqs.map((f) => (
                  <details key={f.id} className="group px-4 py-3">
                    <summary className="cursor-pointer list-none text-sm font-medium marker:hidden">
                      <span className="mr-2 inline-block text-muted transition-transform group-open:rotate-90">›</span>{f.question}
                    </summary>
                    <p className="prose-plain mt-2 pl-4 text-sm text-ink-2">{f.answer}</p>
                  </details>
                ))}
              </div>
            )}
            {extras.assistant && <AskAssistant hackathonId={h.id} signedIn={!!user} loginHref={`/login?callbackUrl=/hackathons/${h.slug}`} aiEnabled={aiEnabled()} />}
          </section>}

          {announcements.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold">Announcements</h2>
              <ul className="space-y-3">
                {announcements.map((a) => (
                  <li key={a.id} className="rounded-lg border border-line bg-surface p-4">
                    <p className="text-xs text-muted"><RelativeTime value={a.createdAt} /></p>
                    <p className="mt-1 font-medium">{a.title}</p>
                    <p className="prose-plain mt-1 text-sm text-ink-2">{a.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            {registered ? (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Your registration</p>
                  <StatusBadge status={registration.status} />
                </div>
                <p className="mt-2 text-[13px] text-muted">
                  {registration.status === "APPROVED" && "You're in. Form your team and get your check-in pass from your event space."}
                  {registration.status === "PENDING" && "Organisers are reviewing your registration. You can already start forming a team."}
                  {registration.status === "WAITLISTED" && "The event is full. You'll move up automatically if a spot opens."}
                  {registration.status === "REJECTED" && "Your registration wasn't accepted for this event."}
                </p>
                {registration.status !== "REJECTED" && (
                  <Button asChild className="mt-4 w-full"><Link href={`/my/events/${h.slug}`}>Open your event space <ArrowRight /></Link></Button>
                )}
              </>
            ) : open ? (
              <>
                <p className="text-sm font-medium">Registration is open</p>
                <p className="mb-4 mt-1 text-[13px] text-muted">Closes <DateTime value={h.registrationClosesAt} /></p>
                {!user ? (
                  <SignInToRegister slug={h.slug} />
                ) : user.role === "PARTICIPANT" ? (
                  <RegisterDialog hackathonId={h.id} title={h.title} requireApproval={h.requireApproval} full={full} requirePhone={h.requirePhone} questions={readQuestions(h.registrationQuestions)} phone={phone} />
                ) : (
                  <p className="rounded-md bg-sunken px-3 py-2 text-[13px] text-muted">You&apos;re signed in as {humanize(user.role).toLowerCase()}. Only participant accounts register.</p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm font-medium">{phase === "upcoming" ? "Registration opens soon" : "Registration is closed"}</p>
                <p className="mt-1 text-[13px] text-muted">
                  {phase === "upcoming" ? <>Opens <DateTime value={h.registrationOpensAt} /></> : "Follow the announcements for updates."}
                </p>
              </>
            )}

            {h.maxParticipants && (
              <div className="mt-5 border-t border-line pt-4">
                <div className="mb-1.5 flex justify-between text-xs text-muted">
                  <span className="flex items-center gap-1"><Users className="size-3.5" /> Seats</span>
                  <span className="tabular">{Math.min(seatsTaken, h.maxParticipants)} / {h.maxParticipants}</span>
                </div>
                <Progress value={percent(seatsTaken, h.maxParticipants)} tone={full ? "warning" : "brand"} />
              </div>
            )}
          </Card>

          {h.resultsPublishedAt && (
            <Button asChild variant="outline" className="w-full"><Link href={`/hackathons/${h.slug}/results`}><Trophy /> View results</Link></Button>
          )}

          <Card className="p-5">
            <p className="mb-3 text-sm font-medium">Timeline</p>
            <ol className="relative space-y-4 border-l border-line pl-4">
              {timeline.map((t) => {
                const past = new Date(t.at) < new Date();
                return (
                  <li key={t.label} className="relative">
                    <span className={`absolute -left-[21px] top-1 size-2.5 rounded-full border-2 ${past ? "border-brand bg-brand" : "border-line-strong bg-surface"}`} />
                    <p className={`text-[13px] ${past ? "text-muted" : "font-medium text-ink"}`}>{t.label}</p>
                    <p className="text-xs text-muted"><DateTime value={t.at} /></p>
                  </li>
                );
              })}
            </ol>
          </Card>

          {h.contactEmail && (
            <a href={`mailto:${h.contactEmail}`} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-[13px] text-muted hover:text-ink">
              <Mail className="size-4" /> {h.contactEmail}
            </a>
          )}
        </aside>
      </div>
    </>
  );
}
