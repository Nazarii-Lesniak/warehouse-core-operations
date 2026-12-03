import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-brand-primary text-text-inverse hover:bg-brand-primary-hover",
        secondary:
          "bg-surface-muted text-text-primary border border-border-default hover:bg-surface-subtle",
        outline:
          "border border-border-strong bg-surface text-text-primary hover:bg-surface-muted",
        ghost: "text-text-primary hover:bg-surface-subtle",
        danger: "bg-status-danger text-text-inverse hover:opacity-90",
      },
      size: {
        small: "h-8 px-3 text-xs",
        medium: "h-10 px-4 py-2",
        large: "h-12 px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "medium",
    },
  },
);

export interface ButtonProps
  extends ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

/**
 * Accessible button primitive built on Radix Slot and semantic design tokens.
 */
export function Button({
  className,
  variant,
  size,
  asChild = false,
  type = "button",
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : "button";

  return (
    <Component
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
