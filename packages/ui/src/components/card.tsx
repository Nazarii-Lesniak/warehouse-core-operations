import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export type CardProps = ComponentProps<"div">;

/**
 * Light-surface container card styled exclusively with semantic surface and border tokens.
 */
export function Card({ className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border-default bg-surface text-text-primary shadow-sm",
        className,
      )}
      {...props}
    />
  );
}

export type CardHeaderProps = ComponentProps<"div">;

/**
 * Header region for a Card component.
 */
export function CardHeader({ className, ...props }: CardHeaderProps) {
  return (
    <div
      className={cn("flex flex-col gap-1.5 p-6", className)}
      {...props}
    />
  );
}

export type CardTitleProps = ComponentProps<"h3">;

/**
 * Heading element for a Card header.
 */
export function CardTitle({ className, ...props }: CardTitleProps) {
  return (
    <h3
      className={cn(
        "text-lg font-semibold leading-none tracking-tight text-text-primary",
        className,
      )}
      {...props}
    />
  );
}

export type CardContentProps = ComponentProps<"div">;

/**
 * Primary body region for a Card component.
 */
export function CardContent({ className, ...props }: CardContentProps) {
  return <div className={cn("p-6 pt-0", className)} {...props} />;
}
