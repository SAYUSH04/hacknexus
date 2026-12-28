import type { TourKind } from "@/lib/nexi-tour";

/** Put on a dashboard when there is something to tour: says which tour, and the page it walks through. */
export function TourStart({ kind, href }: { kind: TourKind; href: string }) {
  return <span hidden data-tour-start={kind} data-tour-href={href} />;
}
