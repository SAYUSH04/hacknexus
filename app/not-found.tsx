import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Mascot } from "@/components/common/mascot";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Mascot mood="oops" className="size-32" title="Nexi looking confused" />
      <p className="mt-8 font-mono text-sm text-muted">404</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight">This page doesn&apos;t exist, or you don&apos;t have access to it</h1>
      <p className="mt-2 max-w-md text-sm text-muted">Check the link, or head back to somewhere familiar.</p>
      <div className="mt-8 flex gap-2">
        <Button asChild><Link href="/dashboard">Go to dashboard</Link></Button>
        <Button asChild variant="outline"><Link href="/hackathons">Browse hackathons</Link></Button>
      </div>
    </main>
  );
}
