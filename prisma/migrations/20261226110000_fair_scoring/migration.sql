-- AlterTable
ALTER TABLE "public"."Hackathon" ADD COLUMN     "fairScoring" BOOLEAN NOT NULL DEFAULT true;

-- Results that are already out were ranked by the plain average.
UPDATE "public"."Hackathon" SET "fairScoring" = false WHERE "resultsPublishedAt" IS NOT NULL;
