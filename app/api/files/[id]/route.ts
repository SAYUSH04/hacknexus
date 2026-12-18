import { prisma } from "@/lib/prisma";

// Serves files kept in Postgres. Uploaded files are public by URL (like a CDN link);
// the ids are unguessable cuids. Strict headers stop them being run as pages.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = await prisma.storedFile.findUnique({ where: { id }, select: { data: true, mimeType: true, filename: true } });
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${file.mimeType === "application/pdf" ? "inline" : "inline"}; filename="${file.filename.replace(/"/g, "")}"`,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
