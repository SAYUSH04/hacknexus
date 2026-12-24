"use client";

import { KeyRound, MoreHorizontal, ShieldOff, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAction } from "@/hooks/use-action";

export function UserRowActions({ userId, isActive, twoStep }: { userId: string; isActive: boolean; twoStep: boolean }) {
  const { run } = useAction();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label="User actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={async () => {
          const res = await run<{ url: string }>(`/api/admin/users/${userId}/reset-link`, { body: {}, refresh: false });
          if (res) {
            await navigator.clipboard.writeText(res.url).catch(() => undefined);
            toast.success("Reset link copied. It works once and expires in 30 minutes.", { description: res.url, duration: 15000 });
          }
        }}><KeyRound /> Create password reset link</DropdownMenuItem>
        {twoStep && (
          <DropdownMenuItem onSelect={() => confirm("Turn off two-step sign-in for this person? Only do this if they've lost their phone and asked you themselves.") && run(`/api/admin/users/${userId}/two-step`, { method: "DELETE", success: "Two-step sign-in turned off" })}><ShieldOff /> Turn off two-step sign-in</DropdownMenuItem>
        )}
        {isActive ? (
          <DropdownMenuItem className="text-danger data-[highlighted]:text-danger" onSelect={() => confirm("Deactivate this account? They'll be signed out and can't sign in.") && run(`/api/admin/users/${userId}`, { method: "PATCH", body: { isActive: false }, success: "Account deactivated" })}><UserX /> Deactivate</DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => run(`/api/admin/users/${userId}`, { method: "PATCH", body: { isActive: true }, success: "Account reactivated" })}><UserCheck /> Reactivate</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
