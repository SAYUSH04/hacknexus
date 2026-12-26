-- CreateEnum
CREATE TYPE "public"."CertificateTemplateKind" AS ENUM ('PARTICIPATION', 'AWARD');

-- CreateTable
CREATE TABLE "public"."CertificateTemplate" (
    "hackathonId" TEXT NOT NULL,
    "kind" "public"."CertificateTemplateKind" NOT NULL,
    "fileId" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "layout" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CertificateTemplate_pkey" PRIMARY KEY ("hackathonId","kind")
);

-- CreateIndex
CREATE UNIQUE INDEX "CertificateTemplate_fileId_key" ON "public"."CertificateTemplate"("fileId");

-- AddForeignKey
ALTER TABLE "public"."CertificateTemplate" ADD CONSTRAINT "CertificateTemplate_hackathonId_fkey" FOREIGN KEY ("hackathonId") REFERENCES "public"."Hackathon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CertificateTemplate" ADD CONSTRAINT "CertificateTemplate_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."StoredFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
