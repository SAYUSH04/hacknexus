-- CreateEnum
CREATE TYPE "public"."ExperienceLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');

-- CreateEnum
CREATE TYPE "public"."ScheduleKind" AS ENUM ('CEREMONY', 'WORKSHOP', 'MEAL', 'MENTORING', 'DEADLINE', 'JUDGING', 'SOCIAL', 'OTHER');

-- CreateEnum
CREATE TYPE "public"."SponsorTier" AS ENUM ('TITLE', 'PLATINUM', 'GOLD', 'SILVER', 'BRONZE', 'PARTNER');

-- CreateEnum
CREATE TYPE "public"."MentorRequestStatus" AS ENUM ('OPEN', 'ACCEPTED', 'RESOLVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "public"."SimilarityStatus" AS ENUM ('PENDING', 'CLEARED', 'NEEDS_FOLLOW_UP');

-- AlterEnum
ALTER TYPE "public"."AnnouncementAudience" ADD VALUE 'MENTORS';

-- AlterEnum
ALTER TYPE "public"."NotificationType" ADD VALUE 'MENTORING';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "public"."Role" ADD VALUE 'MENTOR';
ALTER TYPE "public"."Role" ADD VALUE 'SPONSOR';

-- AlterEnum
ALTER TYPE "public"."StaffRole" ADD VALUE 'MENTOR';

-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN     "experienceLevel" "public"."ExperienceLevel",
ADD COLUMN     "interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "lookingForTeam" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "preferredRole" TEXT,
ADD COLUMN     "shareWithSponsors" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sponsorId" TEXT;

-- CreateTable
CREATE TABLE "public"."ScheduleItem" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "kind" "public"."ScheduleKind" NOT NULL DEFAULT 'OTHER',
    "location" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."FaqEntry" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FaqEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AssistantQuestion" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "userId" TEXT,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "answered" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."MentorSession" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "topic" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "teamId" TEXT,
    "bookedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MentorSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."MentorRequest" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "mentorId" TEXT,
    "topic" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "status" "public"."MentorRequestStatus" NOT NULL DEFAULT 'OPEN',
    "sessionId" TEXT,
    "response" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MentorRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Sponsor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "websiteUrl" TEXT,
    "logoUrl" TEXT,
    "brandColor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sponsor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."HackathonSponsor" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "sponsorId" TEXT NOT NULL,
    "tier" "public"."SponsorTier" NOT NULL DEFAULT 'PARTNER',
    "prize" TEXT,
    "challenge" TEXT,
    "perks" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HackathonSponsor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SponsorEvent" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "hackathonSponsorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SponsorEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SimilarityFlag" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "submissionAId" TEXT NOT NULL,
    "submissionBId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "signals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aiSummary" TEXT,
    "status" "public"."SimilarityStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SimilarityFlag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduleItem_hackathonId_startsAt_idx" ON "public"."ScheduleItem"("hackathonId", "startsAt");

-- CreateIndex
CREATE INDEX "FaqEntry_hackathonId_order_idx" ON "public"."FaqEntry"("hackathonId", "order");

-- CreateIndex
CREATE INDEX "AssistantQuestion_hackathonId_createdAt_idx" ON "public"."AssistantQuestion"("hackathonId", "createdAt");

-- CreateIndex
CREATE INDEX "MentorSession_hackathonId_startsAt_idx" ON "public"."MentorSession"("hackathonId", "startsAt");

-- CreateIndex
CREATE INDEX "MentorSession_mentorId_idx" ON "public"."MentorSession"("mentorId");

-- CreateIndex
CREATE INDEX "MentorRequest_hackathonId_status_idx" ON "public"."MentorRequest"("hackathonId", "status");

-- CreateIndex
CREATE INDEX "MentorRequest_mentorId_idx" ON "public"."MentorRequest"("mentorId");

-- CreateIndex
CREATE UNIQUE INDEX "Sponsor_name_key" ON "public"."Sponsor"("name");

-- CreateIndex
CREATE UNIQUE INDEX "HackathonSponsor_hackathonId_sponsorId_key" ON "public"."HackathonSponsor"("hackathonId", "sponsorId");

-- CreateIndex
CREATE INDEX "SponsorEvent_hackathonSponsorId_kind_idx" ON "public"."SponsorEvent"("hackathonSponsorId", "kind");

-- CreateIndex
CREATE INDEX "SimilarityFlag_hackathonId_status_idx" ON "public"."SimilarityFlag"("hackathonId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SimilarityFlag_submissionAId_submissionBId_key" ON "public"."SimilarityFlag"("submissionAId", "submissionBId");

-- AddForeignKey
ALTER TABLE "public"."User" ADD CONSTRAINT "User_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "public"."Sponsor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ScheduleItem" ADD CONSTRAINT "ScheduleItem_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."FaqEntry" ADD CONSTRAINT "FaqEntry_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssistantQuestion" ADD CONSTRAINT "AssistantQuestion_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AssistantQuestion" ADD CONSTRAINT "AssistantQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorSession" ADD CONSTRAINT "MentorSession_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorSession" ADD CONSTRAINT "MentorSession_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorSession" ADD CONSTRAINT "MentorSession_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorRequest" ADD CONSTRAINT "MentorRequest_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorRequest" ADD CONSTRAINT "MentorRequest_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorRequest" ADD CONSTRAINT "MentorRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorRequest" ADD CONSTRAINT "MentorRequest_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."MentorRequest" ADD CONSTRAINT "MentorRequest_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "public"."MentorSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."HackathonSponsor" ADD CONSTRAINT "HackathonSponsor_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."HackathonSponsor" ADD CONSTRAINT "HackathonSponsor_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "public"."Sponsor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SponsorEvent" ADD CONSTRAINT "SponsorEvent_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SponsorEvent" ADD CONSTRAINT "SponsorEvent_hackathonSponsorId_fkey" FOREIGN KEY ("hackathonSponsorId") REFERENCES "public"."HackathonSponsor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SimilarityFlag" ADD CONSTRAINT "SimilarityFlag_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SimilarityFlag" ADD CONSTRAINT "SimilarityFlag_submissionAId_fkey" FOREIGN KEY ("submissionAId") REFERENCES "public"."Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SimilarityFlag" ADD CONSTRAINT "SimilarityFlag_submissionBId_fkey" FOREIGN KEY ("submissionBId") REFERENCES "public"."Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SimilarityFlag" ADD CONSTRAINT "SimilarityFlag_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
