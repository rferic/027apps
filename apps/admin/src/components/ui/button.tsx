import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "destructive"
  | "danger"
  | "android";

const variantClasses: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-primary text-primary-foreground hover:opacity-90",
  secondary: "border-border bg-muted text-foreground hover:bg-muted/80",
  ghost: "border-transparent text-accent hover:underline",
  // Quiet destructive action: isolated red outline (dock start, card row).
  destructive: "border-destructive text-destructive hover:bg-destructive/10",
  // Destructive confirmation: filled red, reserved for the confirm button.
  danger: "border-transparent bg-destructive text-destructive-foreground hover:opacity-90",
  // Platform action: the Android brand green, always with its glyph.
  android: "border-transparent bg-android text-android-foreground hover:opacity-90",
};

const baseClasses =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  variant?: ButtonVariant;
}

export function Button({ variant = "primary", type = "button", className, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(baseClasses, variantClasses[variant], className)}
      {...rest}
    />
  );
}