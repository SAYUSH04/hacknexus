-- Registering teams from a Google Form. Only adds columns and one table; existing teams are unchanged.
-- AlterTable
ALTER TABLE "public"."Registration" ADD COLUMN IF NOT EXISTS "formAnswers" JSONB,
ADD COLUMN IF NOT EXISTS "phone" TEXT;

-- AlterTable
ALTER TABLE "public"."Team" ADD COLUMN     "importKey" TEXT,
ADD COLUMN     "needsName" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "public"."FormImport" (
    "hackathonId" TEXT NOT NULL,
    "sheetUrl" TEXT,
    "columns" JSONB,
    "lastImportAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FormImport_pkey" PRIMARY KEY ("hackathonId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_hackathonId_importKey_key" ON "public"."Team"("hackathonId", "importKey");

-- AddForeignKey
ALTER TABLE "public"."FormImport" ADD CONSTRAINT "FormImport_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

