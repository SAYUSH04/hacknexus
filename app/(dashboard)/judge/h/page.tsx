import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";

/** Target of the "Enter hackathon ID" form; works without JavaScript. */
export default async function OpenByCode({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  await requireRole("JUDGE", "ADMIN");
  const code = (await searchParams).code?.trim().slice(0, 80);
  redirect(code ? `/judge/h/${encodeURIComponent(code.toLowerCase())}` : "/judge");
}
