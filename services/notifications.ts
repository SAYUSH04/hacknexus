import type { NotificationType, Prisma } from "@prisma/client";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { appUrl, emailEnabled, sendEmail } from "@/lib/email";
import { sendPush } from "@/lib/push";

type NotifyInput = {
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  /** Also email it, when email is set up. Keep this for things people must not miss. */
  email?: boolean;
  /** Also send a Web Push alert to the users' phones that turned alerts on. */
  push?: boolean;
  /** Urgent: shown as a full-screen alert in open tabs and pushed at high priority. */
  urgent?: boolean;
};

/** Sends the same in-app notification (and optionally an email) to one or many users. */
export async function notify(
  userIds: string | string[],
  { email, push, urgent, ...input }: NotifyInput,
  tx: Prisma.TransactionClient = prisma,
) {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
  if (ids.length === 0) return;
  await tx.notification.createMany({ data: ids.map((userId) => ({ userId, ...input, urgent: !!urgent })) });
  if (email && emailEnabled()) queueEmails(ids, input);
  if (push || urgent) queuePush(ids, { ...input, urgent });
}

function queuePush(ids: string[], input: { title: string; body?: string; link?: string; urgent?: boolean }) {
  const job = () => sendPush(ids, input).catch((e) => console.error("[push] batch failed", e));
  try {
    after(job);
  } catch {
    void job();
  }
}

/**
 * Emails go out after the response is sent (so a surrounding transaction has
 * committed and the request isn't slowed down). Inactive accounts are skipped.
 */
function queueEmails(ids: string[], input: Omit<NotifyInput, "email">) {
  const job = async () => {
    const users = await prisma.user.findMany({ where: { id: { in: ids }, isActive: true, NOT: { email: { endsWith: "@hnx.local" } } }, select: { email: true, name: true } });
    const link = input.link ? `${appUrl()}${input.link}` : appUrl();
    for (let i = 0; i < users.length; i += 5) {
      await Promise.all(
        users.slice(i, i + 5).map((u) =>
          sendEmail({
            to: u.email,
            subject: input.title,
            text: `Hi ${u.name},\n\n${input.title}${input.body ? `\n\n${input.body}` : ""}\n\nOpen HackNexus: ${link}\n\nYou're getting this because you have a HackNexus account.`,
          }).catch((e) => console.error("[email] failed", e)),
        ),
      );
    }
  };
  try {
    after(job);
  } catch {
    // Outside a request (scripts): send right away.
    void job();
  }
}

export async function listNotifications(userId: string, take = 30) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unread };
}

export async function markRead(userId: string, ids?: string[]) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
}
