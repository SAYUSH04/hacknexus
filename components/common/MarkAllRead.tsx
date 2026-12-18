"use client";

import { CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";

export function MarkAllRead() {
  const { run, busy } = useAction();
  return (
    <Button variant="outline" loading={busy} onClick={() => run("/api/notifications/read", { body: {}, success: "All caught up" })}>
      <CheckCheck /> Mark all as read
    </Button>
  );
}
