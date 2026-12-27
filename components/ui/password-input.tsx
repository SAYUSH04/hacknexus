"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Password box with an eye button to check what was typed. `className` sizes the whole control.
 * It hides again when the form is sent, so nothing stays readable on a shared or projected screen.
 */
export function PasswordInput({ className, what = "password", ...props }: Omit<React.ComponentProps<"input">, "type"> & { what?: string }) {
  const [shown, setShown] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const form = box.current?.closest("form");
    const hide = () => setShown(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);

  return (
    <div ref={box} className={cn("relative self-start", className)}>
      {/* Edge draws its own eye (::-ms-reveal); hide it so there is only one. */}
      <Input {...props} type={shown ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="pr-11 [&::-ms-reveal]:hidden" />
      <button
        type="button"
        aria-label={`${shown ? "Hide" : "Show"} ${what}`}
        title={`${shown ? "Hide" : "Show"} ${what}`}
        aria-controls={props.id}
        // Keep the cursor in the box, so a phone's keyboard doesn't close.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShown(!shown)}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-md text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-pastel/70"
      >
        {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
