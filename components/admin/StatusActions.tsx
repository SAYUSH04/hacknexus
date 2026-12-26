"use client";

import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, Eye, EyeOff, MoreHorizontal, Trash2, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAction } from "@/hooks/use-action";

export function StatusActions({ id, slug, status }: { id: string; slug: string; status: "DRAFT" | "PUBLISHED" | "COMPLETED" | "ARCHIVED" }) {
  const router = useRouter();
  const { run, busy } = useAction();
  const setStatus = (s: string, msg: string) => run(`/api/hackathons/${id}/status`, { body: { status: s }, success: msg });
  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="ghost"><Link href={`/hackathons/${slug}`} target="_blank"><ExternalLink /> Public page</Link></Button>
      {status !== "PUBLISHED" ? (
        <Button variant="brand" loading={busy} onClick={() => setStatus("PUBLISHED", status === "COMPLETED" ? "Reopened" : "Published. The event is now public.")}><Eye /> {status === "COMPLETED" ? "Reopen" : "Publish"}</Button>
      ) : (
        <Button variant="outline" loading={busy} onClick={() => confirm("Unpublish? The public page will be hidden.") && setStatus("DRAFT", "Moved back to draft")}><EyeOff /> Unpublish</Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          {status === "PUBLISHED" && <DropdownMenuItem onSelect={() => confirm("Mark this event as completed? It stays public as a past event, and sign-ups and submissions close.") && setStatus("COMPLETED", "Marked as completed")}><CheckCircle2 /> Mark as completed</DropdownMenuItem>}
          {status !== "ARCHIVED" && <DropdownMenuItem onSelect={() => confirm("Archive this hackathon? It will be hidden from listings.") && setStatus("ARCHIVED", "Archived")}><Archive /> Archive</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-danger data-[highlighted]:text-danger"
            onSelect={async () => {
              if (!confirm("Delete this hackathon permanently? This removes every registration, team and submission.")) return;
              const ok = await run(`/api/hackathons/${id}`, { method: "DELETE", success: "Hackathon deleted", refresh: false });
              if (ok) router.push("/admin/hackathons");
            }}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
