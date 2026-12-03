import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-brand-primary-subtle text-brand-primary",
        secondary:
          "border-border-default bg-surface-muted text-text-secondary",
        outline: "border-border-strong bg-surface text-text-primary",
        success:
          "border-transparent bg-status-success-surface text-status-success",
        warning:
          "border-transparent bg-status-warning-surface text-status-warning",
        danger:
          "border-transparent bg-status-danger-surface text-status-danger",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends ComponentProps<"span">,
    VariantProps<typeof badgeVariants> {}

/**
 * Compact status and metadata badge styled with semantic light-theme tokens.
 */
export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
