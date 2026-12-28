import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-black hover:bg-accent/85",
        secondary: "bg-raised text-ink border border-line hover:border-muted/60",
        ghost: "text-muted hover:text-ink hover:bg-raised",
        danger: "border border-bad/40 text-bad hover:bg-bad/10",
      },
      size: { md: "h-10 px-4", sm: "h-8 px-3 text-xs", icon: "size-10" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export function Button({ asChild, variant, size, className, ...p }: ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean }) {
  const C = asChild ? Slot : "button";
  return <C className={cn(button({ variant, size }), className)} {...(!asChild && !p.type && { type: "button" })} {...p} />;
}

const field = "w-full rounded-lg border border-line bg-bg px-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none disabled:opacity-50";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(field, "h-10", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(field, "h-10 pr-8", className)} {...p} />;

export const Card = ({ className, ...p }: ComponentProps<"section">) => <section className={cn("rounded-xl border border-line bg-surface p-5", className)} {...p} />;

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Check({ label, hint, ...p }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent" {...p} />
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

const tones = {
  neutral: "bg-raised text-muted", accent: "bg-accent/15 text-accent", anime: "bg-anime/15 text-anime",
  ok: "bg-ok/15 text-ok", info: "bg-info/15 text-info", bad: "bg-bad/15 text-bad",
};
export type Tone = keyof typeof tones;
export const Badge = ({ tone = "neutral", className, ...p }: ComponentProps<"span"> & { tone?: Tone }) => (
  <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)} {...p} />
);

export function Notice({ tone = "neutral", children, className }: { tone?: "neutral" | "bad" | "ok" | "accent"; children: ReactNode; className?: string }) {
  const c = { neutral: "border-line bg-raised text-muted", bad: "border-bad/30 bg-bad/10 text-bad", ok: "border-ok/30 bg-ok/10 text-ok", accent: "border-accent/30 bg-accent/10 text-accent" }[tone];
  return <div role={tone === "bad" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-sm", c, className)}>{children}</div>;
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed border-line px-5 py-8 text-center text-sm text-muted">{children}</p>
);
