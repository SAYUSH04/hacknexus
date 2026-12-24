-- Only adds columns and indexes. Defaults keep every existing event behaving as before.
ALTER TABLE "Hackathon" ADD COLUMN     "requirePhone" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "registrationQuestions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "resultsWinnersOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "shareFeedback" BOOLEAN NOT NULL DEFAULT false;

-- IF NOT EXISTS: the Google Form import adds the same two columns.
ALTER TABLE "Registration" ADD COLUMN IF NOT EXISTS "phone" TEXT,
ADD COLUMN IF NOT EXISTS "formAnswers" JSONB;

ALTER TABLE "Team" ADD COLUMN     "joinCode" TEXT,
ADD COLUMN     "extendedUntil" TIMESTAMP(3);

CREATE UNIQUE INDEX "Team_joinCode_key" ON "Team"("joinCode");
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");
