import type { Metadata } from "next";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Eyebrow, Window } from "@/components/common/retro";
import { Button } from "@/components/ui/button";
import { appUrl } from "@/lib/email";

export const metadata: Metadata = {
  title: "Get the app",
  description: "Install HackNexus on Android, iPhone or a computer.",
};

// The QR code needs the site's own address, which is only known at run time.
export const dynamic = "force-dynamic";

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-2 marker:font-pixel marker:text-brand">
      {items.map((s) => <li key={s}>{s}</li>)}
    </ol>
  );
}

export default async function InstallPage() {
  const qrSvg = await QRCode.toString(`${appUrl()}/install`, { type: "svg", margin: 1, width: 148 });
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="flex items-end justify-between gap-8">
        <div>
          <Eyebrow>install</Eyebrow>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Get the HackNexus app</h1>
          <p className="mt-3 max-w-xl text-muted">Same account and same event everywhere. The app opens full screen, gets urgent event alerts, and keeps pages you&apos;ve opened when venue Wi-Fi drops.</p>
        </div>
        <figure className="hidden shrink-0 text-center md:block">
          {/* The code stays black on white in dark mode so every camera can read it. */}
          <div className="overflow-hidden rounded-lg border-[1.5px] border-frame bg-white" role="img" aria-label="QR code that opens this page on a phone" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <figcaption className="mt-2 text-[13px] text-muted">Scan to open on your phone</figcaption>
        </figure>
      </div>

      <div className="mt-10 grid items-start gap-6 md:grid-cols-[1.25fr_1fr]">
        <Window title="android.apk" tone="lime" bodyClassName="p-5 sm:p-6">
          <h2 className="text-xl font-bold">Android</h2>
          <Button asChild size="lg" variant="brand" className="mt-4">
            <a href="/hacknexus.apk" download="HackNexus.apk"><Download /> Download the APK</a>
          </Button>
          <Steps items={[
            "Open the downloaded HackNexus.apk file.",
            "If Android asks, allow your browser to install apps, then go back and tap Install.",
            "Open HackNexus, sign in, and tap Alerts at the top so urgent news reaches you.",
          ]} />
          <p className="mt-4 text-[13px] text-muted">Needs Android 6 or newer, with Chrome installed and up to date. Only download it from this page. If your phone won&apos;t install it, open this site in Chrome and choose “Add to Home screen” from the menu.</p>
        </Window>
        <div className="grid gap-6">
          <Window title="iphone.txt" tone="sky" bodyClassName="p-5">
            <h2 className="text-lg font-bold">iPhone and iPad</h2>
            <Steps items={["Open this site in Safari.", "Tap Share, then “Add to Home Screen”.", "Open HackNexus from your home screen and turn on alerts."]} />
          </Window>
          <Window title="computer.txt" tone="peach" bodyClassName="p-5">
            <h2 className="text-lg font-bold">Computer</h2>
            <p className="mt-2 text-sm text-ink-2">Nothing to install: use it in any browser. In Chrome or Edge, the install icon in the address bar gives it its own window.</p>
          </Window>
        </div>
      </div>
    </main>
  );
}
