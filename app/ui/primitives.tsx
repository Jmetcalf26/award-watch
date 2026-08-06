/**
 * Shared presentational primitives.
 *
 * No "use client" and no server-only imports, so the same module compiles into
 * both graphs — a Server Component can render a Card, a client component can
 * render a Button with onClick. Every colour here comes from the semantic
 * tokens in globals.css, which is what makes the theme toggle a one-line
 * attribute change rather than a sweep of `dark:` variants.
 */

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// ------------------------------------------------------------------ layout

export function PageHeader({
  title,
  lede,
  actions,
}: {
  title: string;
  lede?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {lede ? (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            {lede}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({
  children,
  className = "",
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-line bg-card shadow-card ${padded ? "p-4" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({
  children,
  aside,
}: {
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-sm font-semibold tracking-tight">{children}</h2>
      {aside ? <div className="text-xs text-subtle">{aside}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children ? (
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">
          {children}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Wraps a wide table so the page body never scrolls sideways. */
export function TableFrame({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-card shadow-card">
      {children}
    </div>
  );
}

// ----------------------------------------------------------------- controls

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-ink text-page hover:opacity-90 border border-transparent shadow-card",
  secondary:
    "border border-line-strong bg-card text-ink hover:bg-sunken shadow-card",
  ghost: "border border-transparent text-muted hover:bg-sunken hover:text-ink",
  danger: "border border-transparent bg-bad text-white hover:opacity-90",
};

const SIZE: Record<Size, string> = {
  sm: "h-7 px-2.5 text-xs gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
};

function buttonClass(variant: Variant, size: Size, className: string): string {
  return [
    "inline-flex items-center justify-center rounded-lg font-medium",
    "transition-[background-color,opacity,color] disabled:cursor-not-allowed disabled:opacity-45",
    VARIANT[variant],
    SIZE[size],
    className,
  ].join(" ");
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type="button"
      {...props}
      className={buttonClass(variant, size, className)}
    />
  );
}

export function ButtonLink({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link {...props} className={buttonClass(variant, size, className)} />;
}

// -------------------------------------------------------------------- badge

type Tone = "neutral" | "good" | "warn" | "bad" | "info";

const TONE: Record<Tone, string> = {
  neutral: "bg-inset text-muted border-line",
  good: "bg-good-soft text-good border-transparent",
  warn: "bg-warn-soft text-warn border-transparent",
  bad: "bg-bad-soft text-bad border-transparent",
  info: "bg-accent-soft text-accent-ink border-transparent",
};

export function Badge({
  tone = "neutral",
  children,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}

// -------------------------------------------------------------------- notes

const NOTE: Record<"info" | "warn" | "bad", string> = {
  info: "border-line bg-sunken text-muted",
  warn: "border-transparent bg-warn-soft text-warn",
  bad: "border-transparent bg-bad-soft text-bad",
};

export function Note({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn" | "bad";
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-lg border px-3.5 py-2.5 text-sm ${NOTE[tone]}`}>
      {title ? <p className="font-medium">{title}</p> : null}
      <div className={title ? "mt-0.5" : ""}>{children}</div>
    </div>
  );
}

// --------------------------------------------------------------------- stat

export function Stat({
  label,
  value,
  unit,
  detail,
  tone,
}: {
  label: string;
  value: string;
  unit?: string;
  detail?: ReactNode;
  tone?: "accent";
}) {
  return (
    <Card>
      <p className="eyebrow">{label}</p>
      <p
        className={`numeric mt-1.5 text-2xl leading-none font-semibold tracking-tight ${
          tone === "accent" ? "text-accent-ink" : ""
        }`}
      >
        {value}
        {unit ? (
          <span className="ml-1 text-xs font-normal text-subtle">{unit}</span>
        ) : null}
      </p>
      {detail ? <p className="mt-2 text-xs text-muted">{detail}</p> : null}
    </Card>
  );
}

// -------------------------------------------------------------------- route

/**
 * A route reads as one object, not two words with an arrow between them. The
 * codes are monospace so LAX and DCA line up in a stacked list of watches.
 */
export function Route({
  from,
  to,
  size = "md",
}: {
  from: string;
  to: string;
  size?: "sm" | "md" | "lg";
}) {
  const text = { sm: "text-xs", md: "text-sm", lg: "text-lg" }[size];
  return (
    <span className={`iata inline-flex items-center gap-1.5 ${text}`}>
      {from}
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-3.5 shrink-0 text-subtle"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 12h14M13 7l5 5-5 5" />
      </svg>
      {to}
      <span className="sr-only"> to </span>
    </span>
  );
}

/** Seat counts of 0 mean "not published by this program", never "none left". */
export function Seats({ count }: { count: number }) {
  if (count > 0) return <>{count}</>;
  return (
    <span
      className="cursor-help text-subtle"
      title="This program does not publish seat counts"
    >
      ?
    </span>
  );
}

// ------------------------------------------------------------------- fields

export const FIELD =
  "w-full rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-sm text-ink " +
  "placeholder:text-subtle focus:border-accent focus:outline-none " +
  "[color-scheme:inherit]";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-muted">
        {label}
        {hint ? <span className="ml-1 font-normal text-subtle">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}
