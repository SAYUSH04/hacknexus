import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { BUILT_IN_RUBRICS, type Rubric, type RubricCriterion } from "@/lib/rubrics";

function parseCriteria(json: Prisma.JsonValue): RubricCriterion[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((c) => {
    if (!c || typeof c !== "object" || Array.isArray(c)) return [];
    const o = c as Record<string, unknown>;
    if (typeof o.name !== "string" || typeof o.weight !== "number" || typeof o.maxScore !== "number") return [];
    return [{ name: o.name, description: typeof o.description === "string" ? o.description : null, weight: o.weight, maxScore: o.maxScore }];
  });
}

/** Built-in rubrics first, then ones admins saved. */
export async function listRubrics(): Promise<Rubric[]> {
  const saved = await prisma.rubricPreset.findMany({ orderBy: { createdAt: "desc" } });
  return [
    ...BUILT_IN_RUBRICS,
    ...saved.map((p) => ({ id: p.id, name: p.name, description: p.description ?? "", criteria: parseCriteria(p.criteria), builtIn: false })),
  ];
}

async function findRubric(id: string): Promise<Rubric> {
  const builtIn = BUILT_IN_RUBRICS.find((r) => r.id === id);
  if (builtIn) return builtIn;
  const p = await prisma.rubricPreset.findUnique({ where: { id } });
  if (!p) throw notFound("Rubric preset not found.");
  return { id: p.id, name: p.name, description: p.description ?? "", criteria: parseCriteria(p.criteria), builtIn: false };
}

/** Replaces an event's criteria with a preset's. Refused once judges have submitted scores. */
export async function applyRubric(actor: CurrentUser, hackathonId: string, presetId: string) {
  const rubric = await findRubric(presetId);
  if (rubric.criteria.length === 0) throw badRequest("That preset has no criteria.");
  await prisma.$transaction(async (tx) => {
    const submitted = await tx.evaluation.count({ where: { status: "SUBMITTED", submission: { hackathonId } } });
    if (submitted > 0) throw conflict("Judges have already submitted scores, so the criteria are locked.");
    // Draft scorecards point at the old criteria; they are cleared with them.
    await tx.judgingCriterion.deleteMany({ where: { hackathonId } });
    await tx.judgingCriterion.createMany({
      data: rubric.criteria.map((c, order) => ({ hackathonId, name: c.name, description: c.description ?? null, weight: c.weight, maxScore: c.maxScore, order })),
    });
  });
  await audit(actor.id, "rubric.apply", "Hackathon", hackathonId, { preset: rubric.name });
  return rubric;
}

/** Saves an event's current criteria as a reusable preset. */
export async function saveRubricFromEvent(actor: CurrentUser, hackathonId: string, input: { name: string; description?: string | null }) {
  const criteria = await prisma.judgingCriterion.findMany({ where: { hackathonId }, orderBy: { order: "asc" } });
  if (criteria.length === 0) throw badRequest("Add some criteria before saving them as a preset.");
  if (BUILT_IN_RUBRICS.some((r) => r.name.toLowerCase() === input.name.toLowerCase())) throw conflict("A built-in preset already has that name.");
  const preset = await prisma.rubricPreset.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      createdById: actor.id,
      criteria: criteria.map((c) => ({ name: c.name, description: c.description, weight: c.weight, maxScore: c.maxScore })),
    },
  });
  await audit(actor.id, "rubric.save", "RubricPreset", preset.id, { name: input.name, hackathonId });
  return preset;
}

export async function deleteRubric(actor: CurrentUser, id: string) {
  if (id.startsWith("builtin:")) throw badRequest("Built-in presets can't be deleted.");
  await prisma.rubricPreset.delete({ where: { id } });
  await audit(actor.id, "rubric.delete", "RubricPreset", id);
}

export async function setAutoTieBreak(actor: CurrentUser, hackathonId: string, on: boolean) {
  await prisma.hackathon.update({ where: { id: hackathonId }, data: { autoTieBreak: on } });
  await audit(actor.id, "judging.tiebreak", "Hackathon", hackathonId, { on });
}
