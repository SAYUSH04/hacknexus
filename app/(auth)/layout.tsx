import { Logo } from "@/components/common/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden overflow-hidden bg-night p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo invert />
        <div className="relative z-10 max-w-md">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#2bd4a4]">The hackathon operating system</p>
          <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-tight">
            From first sign-up to final certificate, in one place.
          </h2>
          <ul className="mt-8 space-y-3 text-sm text-white/70">
            <li>Registration with approvals and waitlists</li>
            <li>Teams, invitations and project submissions</li>
            <li>Weighted judging and live leaderboards</li>
            <li>QR check-in and verifiable certificates</li>
          </ul>
        </div>
        <p className="relative z-10 text-xs text-white/40">© {new Date().getFullYear()} HackNexus</p>
        <div className="pointer-events-none absolute -right-24 -top-24 size-[420px] rounded-full border border-night-line" />
        <div className="pointer-events-none absolute -right-8 top-24 size-[260px] rounded-full border border-night-line" />
      </aside>
      <main className="flex flex-col px-6 py-10 sm:px-12">
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
