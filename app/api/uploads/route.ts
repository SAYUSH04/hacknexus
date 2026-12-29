import { route, ok } from "@/lib/api";
import { apiUser } from "@/lib/auth/session";
import { badRequest, forbidden } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { appUrl } from "@/lib/email";
import { assertMayUpload } from "@/services/files";
import { storeFile, UPLOAD_PURPOSES, validateUpload, type UploadPurpose } from "@/lib/storage";

export const POST = route(async (req) => {
  const user = await apiUser();
  await rateLimit(`upload:${user.id}`, 30, 60 * 60 * 1000);
  const form = await req.formData().catch(() => null);
  if (!form) throw badRequest("Send the file as multipart form data.");
  const purpose = String(form.get("purpose") ?? "") as UploadPurpose;
  if (!UPLOAD_PURPOSES.includes(purpose)) throw badRequest("Unknown upload type.");
  if (purpose === "banner" && user.role !== "ADMIN") throw forbidden();
  if (purpose !== "banner") await assertMayUpload(user);
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("No file attached.");
  if (file.size > 4 * 1024 * 1024) throw badRequest("Files must be under 4 MB. Link to bigger ones on Drive or GitHub instead.");
  const data = Buffer.from(await file.arrayBuffer());
  const mimeType = validateUpload(purpose, data);
  const { url } = await storeFile({ baseUrl: appUrl(req), ownerId: user.id, purpose, filename: file.name, mimeType, data });
  return ok({ url }, 201);
});
