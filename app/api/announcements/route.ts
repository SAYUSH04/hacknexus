import { route, parseBody, ok } from "@/lib/api";
import { apiRole, apiUser } from "@/lib/auth/session";
import { announcementSchema } from "@/lib/validations/operations";
import { announcementsFor, createAnnouncement } from "@/services/operations";

export const GET = route(async () => {
  const user = await apiUser();
  return ok({ announcements: await announcementsFor(user) });
});

export const POST = route(async (req) => {
  const admin = await apiRole("ADMIN");
  return ok({ announcement: await createAnnouncement(admin, await parseBody(req, announcementSchema)) }, 201);
});
