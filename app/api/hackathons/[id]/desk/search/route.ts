import { route, ok } from "@/lib/api";
import { searchAttendees } from "@/services/desk";
import { deskUser } from "../_auth";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { id } = await params;
  const user = await deskUser(id);
  return ok({ results: await searchAttendees(user, id, new URL(req.url).searchParams.get("q") ?? "") });
});
