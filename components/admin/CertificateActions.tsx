"use client";

import { Award, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";

export function IssueCertificates({ hackathonId, disabled }: { hackathonId: string; disabled: boolean }) {
  const { run, busy } = useAction();
  return (
    <Button variant="brand" loading={busy} disabled={disabled} onClick={() => run<{ issued: number }>(`/api/hackathons/${hackathonId}/certificates`, { body: {}, success: "Certificates issued" })}>
      <Award /> Issue certificates
    </Button>
  );
}

export function RevokeCertificate({ id }: { id: string }) {
  const { run, busy } = useAction();
  return <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm("Revoke this certificate? Its verification page will show it as revoked.") && run(`/api/certificates/${id}`, { method: "DELETE", success: "Certificate revoked" })}><Ban /> Revoke</Button>;
}
