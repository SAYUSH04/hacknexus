import { apiUser } from "@/lib/auth/session";
import { forbidden } from "@/lib/errors";
import { canActAs } from "@/services/hackathons";

export async function deskUser(hackathonId: string) {
  const user = await apiUser();
  if (!(await canActAs(user, hackathonId, "VOLUNTEER"))) throw forbidden("Only this event's volunteers and admins can use the desk.");
  return user;
}
