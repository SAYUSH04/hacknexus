"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Uploads one file to /api/uploads and hands back its URL. */
export function UploadButton({ purpose, onUploaded, accept, label = "Upload" }: { purpose: "banner" | "screenshot" | "document"; onUploaded: (url: string) => void; accept?: string; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        className="hidden"
        accept={accept ?? (purpose === "document" ? "application/pdf,image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/webp")}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            const body = new FormData();
            body.append("purpose", purpose);
            body.append("file", file);
            const res = await fetch("/api/uploads", { method: "POST", body });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error ?? "Upload failed.");
            onUploaded(data.url);
            toast.success("Uploaded");
          } catch (err) {
            toast.error((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => input.current?.click()}>
        <Upload /> {label}
      </Button>
    </>
  );
}
