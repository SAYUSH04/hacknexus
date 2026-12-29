import { route } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { getCurrentUser } from "@/lib/auth/session";
import { getFileFor } from "@/services/files";

// Serves files kept in Postgres, after checking the viewer may open them (see services/files.ts).
// Strict headers stop an upload being run as a page.
export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const { id } = await params;
  const file = await getFileFor(id, getCurrentUser);
  if (!file) throw notFound("File not found.");
  return new Response(Buffer.from(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `inline; filename="${file.filename.replace(/"/g, "")}"`,
      "Cache-Control": file.isPublic ? "public, max-age=31536000, s-maxage=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox",
    },
  });
});
