import { NextResponse } from "next/server";
import { route, clientIp } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { notFound } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { safeUrl } from "@/lib/utils";
import { recordEngagement } from "@/services/sponsors";

/** Counts a click on a sponsor's website link, then sends the visitor there. */
export const GET = route<{ params: Promise<{ hsId: string }> }>(async (req, { params }) => {
  const { hsId } = await params;
  const hs = await prisma.hackathonSponsor.findUnique({ where: { id: hsId }, include: { sponsor: { select: { websiteUrl: true } } } });
  const target = safeUrl(hs?.sponsor.websiteUrl);
  if (!hs || !target) throw notFound("Sponsor link not found.");
  try {
    await rateLimit(`sponsor-click:${clientIp(req)}:${hsId}`, 1, 30 * 60_000);
    await recordEngagement([hsId], "click");
  } catch {
    // Repeat clicks still redirect; they just aren't counted twice.
  }
  return NextResponse.redirect(target, 302);
});
