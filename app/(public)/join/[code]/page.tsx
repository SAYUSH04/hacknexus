import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { isRegistrationOpen } from "@/lib/phase";
import { readQuestions } from "@/lib/registration-questions";
import { getMyRegistration, lastPhone } from "@/services/registrations";
import { findTeamByJoinCode } from "@/services/teams";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/common/page";
import { Window } from "@/components/common/retro";
import { Button } from "@/components/ui/button";
import { JoinTeamForm } from "@/components/teams/JoinTeamForm";

// The address is a secret: keep it out of search engines and off other sites.
export const metadata: Metadata = { title: "Join a team", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function JoinTeamPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [user, team] = await Promise.all([getCurrentUser(), findTeamByJoinCode(code)]);
  if (user?.mustChangePassword) redirect("/set-password");
  if (!team) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <EmptyState icon={Users} title="This join link doesn't work" description="It may have been turned off or replaced. Ask your team leader for a new one." />
      </div>
    );
  }

  const h = team.hackathon;
  const here = `/join/${code}`;
  const [membership, registration, phone] = user
    ? await Promise.all([
        prisma.teamMember.findFirst({ where: { userId: user.id, hackathonId: h.id }, select: { teamId: true } }),
        getMyRegistration(user.id, h.id),
        lastPhone(user.id),
      ])
    : [null, null, null];
  if (membership?.teamId === team.id) redirect(`/teams/${team.id}`);
  const registered = registration && registration.status !== "CANCELLED";

  let body: React.ReactNode;
  if (h.status !== "PUBLISHED" || new Date() > h.submissionDeadline) body = <Note>Teams for this event are closed.</Note>;
  else if (team._count.members >= h.maxTeamSize) body = <Note>This team is already full.</Note>;
  else if (!user) {
    body = (
      <div className="grid gap-3">
        <Button asChild size="lg" variant="brand"><Link href={`/register?callbackUrl=${encodeURIComponent(here)}`}>Create an account to join</Link></Button>
        <Button asChild size="lg" variant="outline"><Link href={`/login?callbackUrl=${encodeURIComponent(here)}`}>I already have an account</Link></Button>
      </div>
    );
  } else if (user.role !== "PARTICIPANT") body = <Note>Only participant accounts can join a team.</Note>;
  else if (registered && !["PENDING", "APPROVED"].includes(registration.status)) body = <Note>You need a confirmed place at this event before you can join a team.</Note>;
  else if (!registered && !isRegistrationOpen(h)) body = <Note>Registration for this event is closed, so you can&apos;t join unless you registered earlier.</Note>;
  else {
    body = <JoinTeamForm code={code} teamName={team.name} signUp={registered ? null : { requirePhone: h.requirePhone, questions: readQuestions(h.registrationQuestions), phone }} />;
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <Window title="join_team.exe" bodyClassName="p-6 sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight">Join {team.name}</h1>
        <p className="mb-6 mt-1.5 text-sm text-muted">
          For <Link href={`/hackathons/${h.slug}`} className="font-medium text-ink underline">{h.title}</Link> · {team._count.members} of {h.maxTeamSize} members
          {user && !registered && h.requireApproval ? ". Organisers review every registration." : ""}
        </p>
        {body}
      </Window>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md bg-sunken px-3 py-2.5 text-sm text-ink-2">{children}</p>;
}
