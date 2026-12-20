"use client";

import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({ className, children, title, description, ...props }: React.ComponentProps<typeof D.Content> & { title: string; description?: string }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-scrim/30 backdrop-blur-[2px] data-[state=open]:animate-in" />
      <D.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border-[1.5px] border-frame bg-surface shadow-pop",
          className,
        )}
        {...props}
      >
        {/* Title bar, like an old desktop window. */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b-[1.5px] border-frame bg-brand-pastel px-3 py-1.5">
          <span className="truncate font-pixel text-[13px] text-ink">{title.toLowerCase().replace(/\s+/g, "_")}.exe</span>
          <D.Close className="bevel grid size-5 place-items-center rounded-[3px] border border-frame bg-surface text-ink hover:bg-pink" aria-label="Close">
            <X className="size-3" strokeWidth={3} />
          </D.Close>
        </div>
        <div className="p-6">
          <div className="mb-5">
            <D.Title className="text-lg font-bold">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          </div>
          {children}
        </div>
      </D.Content>
    </D.Portal>
  );
}
