import { prisma } from "@/lib/prisma";
import { attendanceSummary } from "./attendance";
import { judgingProgress } from "./judging";

/** Platform-wide numbers for the admin dashboard. All real counts. */
export async function platformStats() {
  const [hackathons, published, users, participants, registrations, pending, approved, teams, submissions, evaluations, assignments] =
    await Promise.all([
      prisma.hackathon.count(),
      prisma.hackathon.count({ where: { status: "PUBLISHED" } }),
      prisma.user.count(),
      prisma.user.count({ where: { role: "PARTICIPANT" } }),
      prisma.registration.count({ where: { status: { not: "CANCELLED" } } }),
      prisma.registration.count({ where: { status: "PENDING" } }),
      prisma.registration.count({ where: { status: "APPROVED" } }),
      prisma.team.count(),
      prisma.submission.count({ where: { status: "SUBMITTED" } }),
      prisma.evaluation.count({ where: { status: "SUBMITTED" } }),
      prisma.judgeAssignment.count(),
    ]);
  return { hackathons, published, users, participants, registrations, pending, approved, teams, submissions, evaluations, assignments };
}

/** Per-event analytics for the admin event overview. */
export async function hackathonStats(hackathonId: string) {
  const [byStatus, teams, drafts, submitted, attendance, judging, signupsRaw, soloApproved] = await Promise.all([
    prisma.registration.groupBy({ by: ["status"], where: { hackathonId }, _count: true }),
    prisma.team.count({ where: { hackathonId } }),
    prisma.submission.count({ where: { hackathonId, status: "DRAFT" } }),
    prisma.submission.count({ where: { hackathonId, status: "SUBMITTED" } }),
    attendanceSummary(hackathonId),
    judgingProgress(hackathonId),
    prisma.registration.findMany({ where: { hackathonId }, select: { createdAt: true }, orderBy: { createdAt: "asc" } }),
    prisma.registration.count({
      where: { hackathonId, status: "APPROVED", user: { teamMemberships: { none: { hackathonId } } } },
    }),
  ]);
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;

  // Sign-ups per day for the trend chart.
  const perDay = new Map<string, number>();
  for (const r of signupsRaw) {
    const day = r.createdAt.toISOString().slice(0, 10);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const signups = [...perDay.entries()].map(([day, n]) => ({ day, n }));

  return {
    registrations: {
      total: byStatus.reduce((s, b) => s + (b.status === "CANCELLED" ? 0 : b._count), 0),
      pending: count("PENDING"),
      approved: count("APPROVED"),
      waitlisted: count("WAITLISTED"),
      rejected: count("REJECTED"),
      cancelled: count("CANCELLED"),
    },
    teams,
    soloApproved,
    submissions: { drafts, submitted },
    attendance,
    judging,
    signups,
  };
}
