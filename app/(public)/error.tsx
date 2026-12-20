"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { Mascot } from "@/components/common/mascot";
import { Button } from "@/components/ui/button";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <Mascot mood="oops" className="mx-auto size-28" title="Nexi looking puzzled" />
      <h1 className="mt-4 text-xl font-extrabold">Something went wrong loading this page</h1>
      <p className="mt-2 text-sm text-muted">It&apos;s been logged{error.digest ? ` (ref ${error.digest})` : ""}. Try again, and if it keeps happening let an organiser know.</p>
      <Button className="mt-6" variant="outline" onClick={reset}><RotateCcw /> Try again</Button>
    </div>
  );
}
