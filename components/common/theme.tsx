"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const KEY = "hnx-theme";

/**
 * Runs before the page paints, so someone who chose dark never sees a flash of
 * the light theme. Light unless they chose dark. Keep it tiny and dependency-free.
 */
export const THEME_SCRIPT = `(function(){try{var d=localStorage.getItem("${KEY}")==="dark";var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

function apply(dark: boolean) {
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

/** Switches between light and dark. Remembered on this device. */
export function ThemeToggle({ className }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    queueMicrotask(() => setDark(document.documentElement.classList.contains("dark")));
    // Another tab changed it.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      apply(e.newValue === "dark");
      setDark(e.newValue === "dark");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const next = !dark;
    try {
      localStorage.setItem(KEY, next ? "dark" : "light");
    } catch {
      /* private mode: still switch for this page */
    }
    apply(next);
    setDark(next);
  }

  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={toggle} className={cn("grid h-9 shrink-0 place-items-center", className)}>
      <span className="relative flex h-6 w-11 items-center justify-between rounded-full border-[1.5px] border-frame bg-sunken px-1 text-muted">
        <Sun className="size-3" /><Moon className="size-3" />
        <span className={cn("absolute left-0.5 grid size-[18px] place-items-center rounded-full border-[1.5px] border-frame bg-lime text-ink transition-transform motion-reduce:transition-none", dark && "translate-x-[19px]")}>
          {dark ? <Moon className="size-2.5" /> : <Sun className="size-2.5" />}
        </span>
      </span>
    </button>
  );
}
