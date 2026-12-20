import "server-only";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import type { CurrentUser } from "@/lib/auth/session";
import { findHackathonForJudge } from "@/services/judge-portal";

/** Opens the event by its ID, or sends the judge back with a friendly message. */
export async function hackathonOrBack(user: CurrentUser, code: string) {
  try {
    return await findHackathonForJudge(user, decodeURIComponent(code));
  } catch (e) {
    if (e instanceof AppError && (e.status === 403 || e.status === 404)) {
      redirect(`/judge?${new URLSearchParams({ code: decodeURIComponent(code).slice(0, 80), missing: "1" })}`);
    }
    throw e;
  }
}
