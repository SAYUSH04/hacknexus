import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { locked } from "@/lib/tx";
import type { problemSchema, publishProblemsSchema } from "@/lib/validations/hackathon";
import type { CurrentUser } from "@/lib/auth/session";
import { createAnnouncement } from "./operations";
import { readState } from "./screen";

/**
 * Problem statements are written as drafts and released with Publish.
 *
 * Drafts are kept in AppSetting, one row each, and only become a
 * ProblemStatement when they are published. So no page, export or search that
 * reads an event's problem statements can show one early, including the backup
 * sites, which share the database but may run an older version.
 */
type ProblemInput = z.infer<typeof problemSchema>;
export type ProblemDraft = { id: string; title: string; description: string; trackId: string | null };

const prefix = (hackathonId: string) => `problem-draft:${hackathonId}:`;
const lock = (hackathonId: string) => `problems:${hackathonId}`;

type Stored = Omit<ProblemDraft, "id"> & { createdAt: string };
const parse = (key: string, value: string) => ({ ...(JSON.parse(value) as Stored), id: key.slice(key.lastIndexOf(":") + 1) });

/** Organisers only: never pass these to a page that others can open. */
export async function listProblemDrafts(hackathonId: string, tx: Prisma.TransactionClient = prisma): Promise<ProblemDraft[]> {
  const rows = await tx.appSetting.findMany({ where: { key: { startsWith: prefix(hackathonId) } } });
  return rows
    .map((r) => parse(r.key, r.value))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(({ id, title, description, trackId }) => ({ id, title, description, trackId }));
}

async function checkTrack(hackathonId: string, trackId?: string | null) {
  if (trackId && !(await prisma.track.findFirst({ where: { id: trackId, hackathonId } }))) throw badRequest("That track doesn't belong to this hackathon.");
}

const toStored = (input: ProblemInput, createdAt: string) =>
  JSON.stringify({ title: input.title, description: input.description, trackId: input.trackId ?? null, createdAt } satisfies Stored);

export async function createProblemDraft(actor: CurrentUser, hackathonId: string, input: ProblemInput) {
  if (!(await prisma.hackathon.findUnique({ where: { id: hackathonId }, select: { id: true } }))) throw notFound("Hackathon not found.");
  await checkTrack(hackathonId, input.trackId);
  const id = randomUUID();
  await prisma.appSetting.create({ data: { key: prefix(hackathonId) + id, value: toStored(input, new Date().toISOString()) } });
  await audit(actor.id, "problem.draft", "Hackathon", hackathonId, { draftId: id });
  return { id };
}

const GONE = "This draft was already published or deleted. Reload the page.";

export async function updateProblemDraft(actor: CurrentUser, hackathonId: string, draftId: string, input: ProblemInput) {
  await checkTrack(hackathonId, input.trackId);
  const key = prefix(hackathonId) + draftId;
  await locked(lock(hackathonId), async (tx) => {
    const row = await tx.appSetting.findUnique({ where: { key } });
    if (!row) throw conflict(GONE);
    await tx.appSetting.update({ where: { key }, data: { value: toStored(input, parse(row.key, row.value).createdAt) } });
  });
  await audit(actor.id, "problem.draft-update", "Hackathon", hackathonId, { draftId });
}

export async function deleteProblemDraft(actor: CurrentUser, hackathonId: string, draftId: string) {
  const { count } = await prisma.appSetting.deleteMany({ where: { key: prefix(hackathonId) + draftId } });
  if (!count) throw conflict(GONE);
  await audit(actor.id, "problem.draft-delete", "Hackathon", hackathonId, { draftId });
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * Releases drafts: they become problem statements, everyone in the event gets
 * an urgent alert, and the projector can switch to the full text. It all
 * happens together or not at all, and a second click can't release twice.
 */
export async function publishProblems(actor: CurrentUser, hackathonId: string, { ids, showOnScreen }: z.infer<typeof publishProblemsSchema>) {
  const published = await locked(lock(hackathonId), async (tx) => {
    const h = await tx.hackathon.findUnique({ where: { id: hackathonId }, select: { slug: true, status: true, screenState: true, tracks: { select: { id: true } } } });
    if (!h) throw notFound("Hackathon not found.");
    if (h.status !== "PUBLISHED") throw badRequest("Publish the event first, or nobody can open the problem statement.");
    const drafts = (await listProblemDrafts(hackathonId, tx)).filter((d) => ids.includes(d.id));
    if (drafts.length !== new Set(ids).size) throw conflict(GONE);

    await tx.appSetting.deleteMany({ where: { key: { in: drafts.map((d) => prefix(hackathonId) + d.id) } } });
    const last = await tx.problemStatement.aggregate({ where: { hackathonId }, _max: { order: true } });
    const created = [];
    for (const [i, d] of drafts.entries()) {
      const trackId = h.tracks.some((t) => t.id === d.trackId) ? d.trackId : null; // the track may be gone by now
      created.push(await tx.problemStatement.create({ data: { hackathonId, title: d.title, description: d.description, trackId, order: (last._max.order ?? -1) + 1 + i } }));
    }

    const one = drafts.length === 1 ? drafts[0]! : null;
    const announcement = await createAnnouncement(
      actor,
      {
        hackathonId,
        title: one ? "The problem statement is out" : "The problem statements are out",
        body: one ? `${one.title}\n\n${clip(one.description, 330)}` : clip(drafts.map((d) => `• ${d.title}`).join("\n"), 480),
        audience: "EVERYONE",
        pinned: true,
        notify: true,
        urgent: true,
      },
      { tx, link: `/hackathons/${h.slug}#problem-statements` },
    );

    const state = readState(h.screenState);
    // The projector shows the full text instead of a shortened alert on top of it.
    // The last few are enough: an urgent notice stays up for 15 minutes.
    state.quietAnnouncementIds = [...state.quietAnnouncementIds, announcement.id].slice(-50);
    if (showOnScreen) {
      state.mode = "problems";
      state.problemIds = created.map((p) => p.id);
      state.updatedAt = new Date().toISOString();
    }
    await tx.hackathon.update({ where: { id: hackathonId }, data: { screenState: state } });
    return created;
  });
  await audit(actor.id, "problem.publish", "Hackathon", hackathonId, { titles: published.map((p) => p.title), showOnScreen });
  return published;
}

export async function removeProblem(actor: CurrentUser, hackathonId: string, problemId: string) {
  await prisma.problemStatement.delete({ where: { id: problemId, hackathonId } });
  await audit(actor.id, "problem.delete", "Hackathon", hackathonId, { problemId });
}

/** Drafts have no foreign key, so deleting an event clears them here. */
export const deleteDraftsOf = (hackathonId: string) => prisma.appSetting.deleteMany({ where: { key: { startsWith: prefix(hackathonId) } } });
