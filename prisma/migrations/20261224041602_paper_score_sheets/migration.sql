-- CreateEnum
CREATE TYPE "public"."ScoreSheetStatus" AS ENUM ('PRINTED', 'CONFIRMED');

-- CreateTable
CREATE TABLE "public"."ScoreSheetBatch" (
    "id" TEXT NOT NULL,
    "hackathonId" TEXT NOT NULL,
    "dateText" TEXT NOT NULL,
    "criteria" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoreSheetBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ScoreSheet" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "status" "public"."ScoreSheetStatus" NOT NULL DEFAULT 'PRINTED',
    "imageFileId" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "ScoreSheet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScoreSheetBatch_hackathonId_createdAt_idx" ON "public"."ScoreSheetBatch"("hackathonId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScoreSheet_code_key" ON "public"."ScoreSheet"("code");

-- CreateIndex
CREATE INDEX "ScoreSheet_teamId_judgeId_idx" ON "public"."ScoreSheet"("teamId", "judgeId");

-- CreateIndex
CREATE INDEX "ScoreSheet_judgeId_idx" ON "public"."ScoreSheet"("judgeId");

-- CreateIndex
CREATE UNIQUE INDEX "ScoreSheet_batchId_teamId_judgeId_key" ON "public"."ScoreSheet"("batchId", "teamId", "judgeId");

-- AddForeignKey
ALTER TABLE "public"."ScoreSheetBatch" ADD CONSTRAINT "ScoreSheetBatch_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ScoreSheet" ADD CONSTRAINT "ScoreSheet_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "public"."ScoreSheetBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ScoreSheet" ADD CONSTRAINT "ScoreSheet_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ScoreSheet" ADD CONSTRAINT "ScoreSheet_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
