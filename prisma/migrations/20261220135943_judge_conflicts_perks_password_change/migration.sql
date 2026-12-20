-- CreateEnum
CREATE TYPE "public"."PerkKind" AS ENUM ('MEAL', 'SWAG', 'OTHER');

-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "public"."JudgeConflict" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JudgeConflict_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Perk" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "public"."PerkKind" NOT NULL DEFAULT 'MEAL',
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Perk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PerkRedemption" (
    "id" TEXT NOT NULL,
    "perkId" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerkRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JudgeConflict_hackathonId_idx" ON "public"."JudgeConflict"("hackathonId");

-- CreateIndex
CREATE UNIQUE INDEX "JudgeConflict_submissionId_judgeId_key" ON "public"."JudgeConflict"("submissionId", "judgeId");

-- CreateIndex
CREATE UNIQUE INDEX "Perk_hackathonId_name_key" ON "public"."Perk"("hackathonId", "name");

-- CreateIndex
CREATE INDEX "PerkRedemption_hackathonId_createdAt_idx" ON "public"."PerkRedemption"("hackathonId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PerkRedemption_perkId_registrationId_key" ON "public"."PerkRedemption"("perkId", "registrationId");

-- AddForeignKey
ALTER TABLE "public"."JudgeConflict" ADD CONSTRAINT "JudgeConflict_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."JudgeConflict" ADD CONSTRAINT "JudgeConflict_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "public"."Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."JudgeConflict" ADD CONSTRAINT "JudgeConflict_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Perk" ADD CONSTRAINT "Perk_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PerkRedemption" ADD CONSTRAINT "PerkRedemption_perkId_fkey" FOREIGN KEY ("perkId") REFERENCES "public"."Perk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PerkRedemption" ADD CONSTRAINT "PerkRedemption_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PerkRedemption" ADD CONSTRAINT "PerkRedemption_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "public"."Registration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PerkRedemption" ADD CONSTRAINT "PerkRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PerkRedemption" ADD CONSTRAINT "PerkRedemption_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
