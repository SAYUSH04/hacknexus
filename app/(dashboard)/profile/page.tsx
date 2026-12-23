import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { publicUserSelect } from "@/services/users";
import { PageHeader } from "@/components/common/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/misc";
import { StatusBadge } from "@/components/common/status";
import { DateTime } from "@/components/common/date-time";
import { TwoStepCard } from "@/components/profile/TwoStepCard";
import { twoStepStatus } from "@/services/two-step";
import { ChangePasswordForm, ProfileForm } from "@/components/profile/ProfileForms";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const me = await requireUser();
  const user = await prisma.user.findUnique({ where: { id: me.id }, select: publicUserSelect });
  if (!user) notFound();
  const twoStep = await twoStepStatus(me.id);
  return (
    <>
      <PageHeader title="Profile & security" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit p-5 text-center">
          <Avatar name={user.name} size="lg" className="mx-auto" />
          <p className="mt-3 font-semibold">{user.name}</p>
          <p className="truncate text-[13px] text-muted">{user.email}</p>
          <div className="mt-3"><StatusBadge status={user.role} /></div>
          <p className="mt-4 text-xs text-muted">Member since <DateTime value={user.createdAt} format="date" /></p>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><div><CardTitle>Public profile</CardTitle><CardDescription>Teammates and organisers see this. Your email is only shown to your team and organisers.</CardDescription></div></CardHeader>
            <CardContent><ProfileForm initial={user} /></CardContent>
          </Card>
          <Card>
            <CardHeader><div><CardTitle>Password</CardTitle><CardDescription>Changing it signs you out on every device. Use a password you don&apos;t use anywhere else.</CardDescription></div></CardHeader>
            <CardContent><ChangePasswordForm /></CardContent>
          </Card>
          {(me.role === "ADMIN" || twoStep.on) && (
            <Card id="two-step">
              <CardHeader><div><CardTitle>Two-step sign-in</CardTitle><CardDescription>Asks for a code from your phone after your password, so a stolen password isn&apos;t enough to get in.</CardDescription></div></CardHeader>
              <CardContent><TwoStepCard {...twoStep} /></CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
