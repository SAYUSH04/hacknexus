import { route, ok } from "@/lib/api";
import { apiRole } from "@/lib/auth/session";
import { resetTwoStep } from "@/services/two-step";

/** Lets an admin back in when they've lost both their phone and their recovery codes. */
export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const admin = await apiRole("ADMIN");
  await resetTwoStep(admin.id, (await params).id);
  return ok();
});
