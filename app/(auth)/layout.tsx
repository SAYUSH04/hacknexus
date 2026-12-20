import { Logo } from "@/components/common/logo";
import { Eyebrow, PixelIcon, Starburst, Sticker, Window } from "@/components/common/retro";
import { ThemeToggle } from "@/components/common/theme";
import { Mascot } from "@/components/common/mascot";

const POINTS: [string, "mint" | "pink" | "butter" | "peach"][] = [
  ["Registration with approvals and waitlists", "mint"],
  ["Teams, invitations and project submissions", "pink"],
  ["Weighted judging and live leaderboards", "butter"],
  ["QR check-in and verifiable certificates", "peach"],
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_minmax(0,560px)]">
      <aside className="relative hidden overflow-hidden border-r-[1.5px] border-frame/15 bg-[linear-gradient(160deg,#e3e7ff_0%,#f1e6fb_55%,#fde9e1_100%)] dark:bg-[linear-gradient(160deg,#262b52_0%,#2d2546_55%,#3a2a2c_100%)] p-10 lg:flex lg:flex-col lg:justify-between">
        <Logo />
        <p aria-hidden className="text-outline pointer-events-none absolute -left-6 top-1/2 -translate-y-1/2 select-none font-display text-[220px] font-extrabold leading-[0.85]">
          HACK<br />NEXUS
        </p>
        <div className="relative z-10 max-w-md">
          <Eyebrow>the hackathon operating system</Eyebrow>
          <h2 className="mt-4 text-[44px] leading-[1.02]">From first sign-up to final certificate, in one place.</h2>
          <Window title="features.txt" tone="lime" className="mt-8" bodyClassName="p-4">
            <ul className="space-y-2.5 text-sm text-ink-2">
              {POINTS.map(([p]) => (
                <li key={p} className="flex items-center gap-2.5">
                  <PixelIcon name="star" className="size-4 shrink-0" />
                  {p}
                </li>
              ))}
            </ul>
          </Window>
        </div>
        <div className="relative z-10 flex items-center justify-between">
          <p className="font-pixel text-[12px] text-muted">© {new Date().getFullYear()} hacknexus</p>
          <Sticker tone="pink" tilt={4}>ship it ♥</Sticker>
        </div>
        <Starburst tone="butter" className="absolute right-10 top-10 size-24 -rotate-6 text-[15px]">hi!</Starburst>
        <Mascot mood="wave" className="absolute right-12 top-36 size-36" title="Nexi waving hello" />
      </aside>
      <main className="relative flex flex-col px-6 py-10 sm:px-12">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <Window title="hacknexus.exe" bodyClassName="p-6 sm:p-8">{children}</Window>
        </div>
      </main>
    </div>
  );
}
