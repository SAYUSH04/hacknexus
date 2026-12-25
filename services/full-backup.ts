import "server-only";
import { gzipSync } from "node:zlib";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { badRequest, conflict, notFound } from "@/lib/errors";
import type { BackupData } from "@/lib/backup-file";

/**
 * A copy of the whole database, made so that it can be put back: accounts
 * (with password hashes, so logins keep working), events, teams, submissions,
 * scores, check-ins and settings. Postgres does the conversion to and from
 * JSON, so new tables and columns are included without touching this file.
 *
 * Uploaded files travel separately (/api/files/[id] and restoreFile), which
 * keeps each request small.
 */
const TABLES = Prisma.dmmf.datamodel.models.map((m) => m.dbName ?? m.name);
/** Emptied by a restore but never copied: short-lived counters and password reset links. */
const NOT_COPIED = new Set(["RateLimit", "PasswordResetToken"]);

// Table and column names come from the schema, never from a request or a backup file.
const id = (name: string) => Prisma.raw(`"${name.replace(/"/g, '""')}"`);

type Tx = Prisma.TransactionClient;

async function newestMigration(tx: Tx) {
  const [row] = await tx.$queryRaw<{ name: string }[]>`
    SELECT migration_name AS name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1`;
  return row?.name ?? "";
}

/** The backup's data part: gzipped JSON of BackupData. Every table is read at the same instant. */
export async function dumpDatabase(): Promise<Buffer> {
  return prisma.$transaction(
    async (tx) => {
      const migration = await newestMigration(tx);
      const files = await tx.storedFile.findMany({ select: { id: true, size: true } });
      const tables: string[] = [];
      for (const t of TABLES) {
        if (NOT_COPIED.has(t)) continue;
        const row = t === "StoredFile" ? Prisma.sql`to_jsonb(t) - 'data'` : Prisma.sql`to_jsonb(t)`;
        const [r] = await tx.$queryRaw<{ rows: string }[]>`SELECT coalesce(jsonb_agg(${row}), '[]')::text AS rows FROM ${id(t)} t`;
        tables.push(`${JSON.stringify(t)}:${r!.rows}`);
      }
      const head = JSON.stringify({ format: 1, takenAt: new Date().toISOString(), migration, files } satisfies Omit<BackupData, "tables">);
      return gzipSync(`${head.slice(0, -1)},"tables":{${tables.join(",")}}}`);
    },
    { isolationLevel: "RepeatableRead", maxWait: 10_000, timeout: 30_000 },
  );
}

/** What this site holds now, so nobody replaces newer data without seeing it. */
export async function databaseSummary() {
  const [users, events, teams, submissions, scorecards, checkIns, last, files] = await Promise.all([
    prisma.user.count(), prisma.hackathon.count(), prisma.team.count(), prisma.submission.count(), prisma.evaluation.count(), prisma.attendance.count(),
    prisma.auditLog.aggregate({ _max: { createdAt: true } }),
    prisma.$queryRaw<{ missing: number }[]>`SELECT count(*)::int AS missing FROM "StoredFile" WHERE octet_length("data") <> "size" AND NOT "inBucket"`,
  ]);
  return { counts: { users, events, teams, submissions, scorecards, "check-ins": checkIns }, lastActivity: last._max.createdAt, missingFiles: files[0]!.missing };
}

/** Parents before children, so foreign keys hold while rows go in. */
async function insertOrder(tx: Tx) {
  const links = await tx.$queryRaw<{ child: string; parent: string }[]>`
    SELECT c.relname AS child, p.relname AS parent FROM pg_constraint k
    JOIN pg_class c ON c.oid = k.conrelid JOIN pg_class p ON p.oid = k.confrelid
    WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace AND k.conrelid <> k.confrelid`;
  const order: string[] = [];
  const visit = (t: string) => {
    if (order.includes(t)) return;
    for (const l of links) if (l.child === t) visit(l.parent);
    order.push(t);
  };
  TABLES.forEach(visit);
  return order;
}

/** Replaces everything in this site's database with the backup. All or nothing: an error leaves the old data in place. */
export async function restoreDatabase(json: string) {
  let backup: BackupData;
  try {
    backup = JSON.parse(json);
  } catch {
    throw badRequest("The backup couldn't be read.");
  }
  if (backup?.format !== 1 || typeof backup.tables !== "object" || !backup.tables || !Array.isArray(backup.tables.User)) throw badRequest("That isn't a HackNexus backup.");
  if (!backup.tables.User.some((u) => u.role === "ADMIN" && u.isActive)) throw badRequest("This backup has no active admin, so nobody could manage the site after restoring it.");
  const unknown = Object.keys(backup.tables).filter((t) => !TABLES.includes(t));

  await prisma.$transaction(
    async (tx) => {
      if (unknown.length || backup.migration > (await newestMigration(tx))) {
        throw conflict("This backup was made by a newer version of HackNexus than this site runs. Deploy the latest version here, then try again.");
      }
      const columns = await tx.$queryRaw<{ table: string; column: string }[]>`
        SELECT table_name AS "table", column_name AS "column" FROM information_schema.columns WHERE table_schema = 'public'`;
      await tx.$executeRaw`TRUNCATE ${Prisma.join(TABLES.map(id))}`;
      for (const t of await insertOrder(tx)) {
        const rows = backup.tables[t];
        if (NOT_COPIED.has(t) || !rows?.length) continue;
        // A column added since the backup was made is left out, so it gets its default.
        // So is "inBucket": restored bytes go into this database, wherever they were kept before.
        const cols = columns.filter((c) => c.table === t && c.column in rows[0]! && !(t === "StoredFile" && c.column === "inBucket")).map((c) => id(c.column));
        const list = Prisma.join(cols);
        const all = JSON.stringify(rows);
        if (t === "StoredFile") {
          await tx.$executeRaw`INSERT INTO ${id(t)} (${list}, "data") SELECT ${list}, ''::bytea FROM jsonb_populate_recordset(null::${id(t)}, ${all}::jsonb)`;
        } else {
          await tx.$executeRaw`INSERT INTO ${id(t)} (${list}) SELECT ${list} FROM jsonb_populate_recordset(null::${id(t)}, ${all}::jsonb)`;
        }
      }
      await tx.auditLog.create({ data: { action: "system.restore", entityType: "Database", metadata: { backupTakenAt: backup.takenAt } } });
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

/** Puts one uploaded file's bytes back. Only fills files the restored data lists as missing. */
export async function restoreFile(fileId: string, data: Buffer) {
  const file = await prisma.storedFile.findUnique({ where: { id: fileId }, select: { size: true } });
  if (!file) throw notFound("This site's data doesn't list that file.");
  if (file.size !== data.length) throw badRequest("The file's size doesn't match the backup.");
  await prisma.$executeRaw`UPDATE "StoredFile" SET "data" = ${data}, "inBucket" = false WHERE "id" = ${fileId} AND octet_length("data") <> "size"`;
}
