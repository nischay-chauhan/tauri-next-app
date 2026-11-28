import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors duration-150",
  {
    variants: {
      variant: {
        neutral:
          "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
        success:
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        info:
          "bg-sky-500/15 text-sky-700 dark:text-sky-300",
        warning:
          "bg-amber-500/15 text-amber-800 dark:text-amber-300",
        accent:
          "bg-violet-500/15 text-violet-700 dark:text-violet-300",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
