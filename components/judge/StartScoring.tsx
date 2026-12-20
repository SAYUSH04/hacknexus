"use client";

import { Gavel } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";

export function StartScoring({ hackathonId, submissionId }: { hackathonId: string; submissionId: string }) {
  const { run, busy } = useAction();
  return (
    <Button className="w-full" loading={busy} onClick={() => run(`/api/hackathons/${hackathonId}/judging/claim`, { body: { submissionId }, success: "Scorecard ready" })}>
      <Gavel /> Start evaluating this team
    </Button>
  );
}
