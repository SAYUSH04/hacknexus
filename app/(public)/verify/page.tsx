import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Verify a certificate" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  if (code?.trim()) redirect(`/verify/${encodeURIComponent(code.trim().toUpperCase())}`);
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <ShieldCheck className="mx-auto size-10 text-brand" />
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Verify a certificate</h1>
      <p className="mt-2 text-sm text-muted">Enter the ID printed on a HackNexus certificate, for example HNX-7K2P-QW9D.</p>
      <form className="mt-8 flex gap-2">
        <Input name="code" placeholder="HNX-XXXX-XXXX" className="font-mono uppercase" required aria-label="Certificate ID" />
        <Button type="submit">Verify</Button>
      </form>
    </div>
  );
}
