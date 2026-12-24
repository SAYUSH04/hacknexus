import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono, Pixelify_Sans } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { ServiceWorker } from "@/components/pwa/ServiceWorker";
import { BackupSiteBadge } from "@/components/backup/BackupSiteBadge";
import { THEME_SCRIPT } from "@/components/common/theme";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["600", "700", "800"] });
const pixelify = Pixelify_Sans({ variable: "--font-pixelify", subsets: ["latin"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: { default: "HackNexus — The Hackathon Operating System", template: "%s · HackNexus" },
  description:
    "Run every part of a hackathon in one place: registration, teams, submissions, judging, check-in, results and certificates.",
  applicationName: "HackNexus",
  appleWebApp: { capable: true, title: "HackNexus", statusBarStyle: "default" },
  metadataBase: new URL(process.env.APP_URL ?? process.env.AUTH_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000"),
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#cdd4ff" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1d2e" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${bricolage.variable} ${pixelify.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        {/* Sets light/dark before first paint. It sits at the top of <body>, not in a
            hand-written <head>: a custom <head> made hydration fail intermittently
            once the service worker was serving pages. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {children}
        <BackupSiteBadge />
        <ServiceWorker />
        <Toaster position="bottom-right" offset={{ bottom: 24, right: 112 }} toastOptions={{ className: "!rounded-md !border-2 !border-frame !bg-surface !text-ink !text-sm !shadow-[3px_3px_0_var(--color-frame)]" }} />
      </body>
    </html>
  );
}
