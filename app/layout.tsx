import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "HackNexus — The Hackathon Operating System", template: "%s · HackNexus" },
  description:
    "Run every part of a hackathon in one place: registration, teams, submissions, judging, check-in, results and certificates.",
  metadataBase: new URL(process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <Toaster position="bottom-right" toastOptions={{ className: "!rounded-lg !border-line !text-sm" }} />
      </body>
    </html>
  );
}
