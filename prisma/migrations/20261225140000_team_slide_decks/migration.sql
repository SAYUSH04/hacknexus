-- AlterTable
ALTER TABLE "public"."StoredFile" ADD COLUMN     "deckId" TEXT,
ADD COLUMN     "inBucket" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "part" INTEGER;

-- CreateTable
CREATE TABLE "public"."SlideDeck" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" TEXT,
    "uploadKey" TEXT NOT NULL,
    "container" TEXT,
    "hasSlides" BOOLEAN NOT NULL DEFAULT false,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlideDeck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SlideDeck_teamId_idx" ON "public"."SlideDeck"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "StoredFile_deckId_part_key" ON "public"."StoredFile"("deckId", "part");

-- AddForeignKey
ALTER TABLE "public"."StoredFile" ADD CONSTRAINT "StoredFile_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "public"."SlideDeck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SlideDeck" ADD CONSTRAINT "SlideDeck_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SlideDeck" ADD CONSTRAINT "SlideDeck_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

