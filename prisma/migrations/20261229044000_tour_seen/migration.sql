-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN "tourSeenAt" TIMESTAMP(3);

-- Everyone who has already signed in is past their first time. Accounts still on a temporary password haven't been used yet.
UPDATE "public"."User" SET "tourSeenAt" = CURRENT_TIMESTAMP WHERE NOT "mustChangePassword";
