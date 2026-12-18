"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/client";

/**
 * Runs an API call, shows a toast, and refreshes server components on success.
 * Keeps every button/form in the app behaving the same way.
 */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function run<T>(
    url: string,
    opts: { method?: string; body?: unknown; success?: string; refresh?: boolean; onSuccess?: (data: T) => void } = {},
  ): Promise<T | undefined> {
    setBusy(true);
    try {
      const data = await api<T>(url, { method: opts.method, body: opts.body });
      if (opts.success) toast.success(opts.success);
      opts.onSuccess?.(data);
      if (opts.refresh !== false) startTransition(() => router.refresh());
      return data;
    } catch (e) {
      toast.error((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  return { run, busy };
}
