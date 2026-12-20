import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// Outlined "sticker" look: thin ink edge, soft offset shadow that presses in.
const sticker =
  "border-[1.5px] border-frame shadow-[3px_3px_0_var(--color-shade)] hover:-translate-y-px hover:shadow-[4px_4px_0_var(--color-shade)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[background-color,box-shadow,transform] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: `${sticker} bg-brand-pastel text-ink hover:brightness-95 dark:hover:brightness-125`,
        brand: `${sticker} bg-lime text-ink hover:brightness-95 dark:hover:brightness-125`,
        outline: `${sticker} bg-surface text-ink hover:bg-sunken`,
        ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
        danger: `${sticker} bg-danger-soft text-danger hover:brightness-95 dark:hover:brightness-125`,
        "danger-outline": "border-[1.5px] border-danger/40 text-danger bg-surface hover:bg-danger-soft",
        link: "text-brand underline-offset-4 hover:underline px-0 h-auto",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 px-3 text-[13px]",
        lg: "h-11 px-6 text-[15px]",
        icon: "size-9",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({ className, variant, size, asChild = false, loading, children, disabled, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp className={cn(buttonVariants({ variant, size, className }))} disabled={disabled || loading} {...props}>
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2 className="animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}

export { buttonVariants };
