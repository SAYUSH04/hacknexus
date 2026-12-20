"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type Choice = "light" | "dark" | "system";
const KEY = "hnx-theme";

/**
 * Runs in <head> before the page paints, so a dark-mode visitor never sees a
 * flash of the light theme. Keep it tiny and dependency-free.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

function apply(choice: Choice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

function readChoice(): Choice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Light / Dark / Match device. Remembered on this device. */
export function ThemeToggle({ className }: { className?: string }) {
  const [choice, setChoice] = useState<Choice>("system");
  const [dark, setDark] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setChoice(readChoice());
      setDark(document.documentElement.classList.contains("dark"));
    });
    // "Match device" follows the OS switching between light and dark.
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readChoice() === "system") {
        apply("system");
        setDark(mq.matches);
      }
    };
    mq.addEventListener("change", onChange);
    // Another tab changed it.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const c = readChoice();
      apply(c);
      setChoice(c);
      setDark(document.documentElement.classList.contains("dark"));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function pick(c: Choice) {
    try {
      if (c === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, c);
    } catch {
      /* private mode: still switch for this page */
    }
    apply(c);
    setChoice(c);
    setDark(document.documentElement.classList.contains("dark"));
  }

  const options: { id: Choice; label: string; icon: typeof Sun }[] = [
    { id: "light", label: "Light", icon: Sun },
    { id: "dark", label: "Dark", icon: Moon },
    { id: "system", label: "Match device", icon: Monitor },
  ];
  const Icon = dark ? Moon : Sun;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn("rounded-md p-2 text-muted hover:bg-sunken hover:text-ink", className)} aria-label={`Theme: ${options.find((o) => o.id === choice)!.label}. Change theme`}>
        <Icon className="size-[18px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-44">
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        {options.map((o) => (
          <DropdownMenuItem key={o.id} onSelect={() => pick(o.id)} className={cn(choice === o.id && "font-semibold text-ink")}>
            <o.icon /> {o.label}
            {choice === o.id && <span className="ml-auto font-pixel text-[11px] text-brand">on</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
