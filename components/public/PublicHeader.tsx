import Link from "next/link";
import { Logo } from "@/components/common/logo";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/session";
import { ThemeToggle } from "@/components/common/theme";

export async function PublicHeader() {
  const user = await getCurrentUser();
  return (
    <header className="sticky top-0 z-30 border-b-[1.5px] border-frame/15 bg-canvas/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden items-center gap-5 text-[13.5px] font-medium text-ink-2 sm:flex">
            <Link href="/hackathons" className="hover:text-ink">Hackathons</Link>
            <Link href="/verify" className="hover:text-ink">Verify a certificate</Link>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <Button asChild size="sm"><Link href="/dashboard">Dashboard</Link></Button>
          ) : (
            <>
              <Button asChild size="sm" variant="ghost"><Link href="/login">Sign in</Link></Button>
              <Button asChild size="sm"><Link href="/register">Get started</Link></Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-24 border-t-[1.5px] border-frame/15 bg-surface/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="font-pixel text-[13px]">hacknexus :: the hackathon operating system</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/hackathons" className="hover:text-ink">Hackathons</Link>
          <Link href="/verify" className="hover:text-ink">Verify certificate</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
          <Link href="/code-of-conduct" className="hover:text-ink">Code of conduct</Link>
          <Link href="/login" className="hover:text-ink">Sign in</Link>
        </div>
      </div>
    </footer>
  );
}
