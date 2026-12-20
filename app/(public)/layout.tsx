import { PublicHeader, PublicFooter } from "@/components/public/PublicHeader";
import { NexiGuide } from "@/components/nexi/NexiGuide";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <div className="flex-1">{children}</div>
      <PublicFooter />
      <NexiGuide />
    </div>
  );
}
