"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

/**
 * Navigation and theme control.
 *
 * Client-side because both need something the server does not have: the active
 * route, and the viewer's stored theme preference.
 */

export const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/chat", label: "Ask" },
  { href: "/search", label: "Search" },
  { href: "/alerts", label: "Alerts" },
  { href: "/activity", label: "Activity" },
] as const;

export function Nav() {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-0.5">
      {NAV.map((item) => {
        // "/" would otherwise match every route.
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-lg px-2.5 py-1.5 text-sm transition-colors ${
              active
                ? "bg-inset font-medium text-ink"
                : "text-muted hover:bg-sunken hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

// ------------------------------------------------------------------- theme

export type ThemeChoice = "light" | "dark" | "system";

export const THEME_KEY = "award-watch-theme";

/**
 * Runs before first paint, so the page never flashes the wrong theme. Inlined
 * as a string because it must execute ahead of hydration. Resolves "system" to
 * a concrete value: everything downstream keys off [data-theme] alone, which
 * is what lets a manual choice beat the media query.
 */
export const THEME_SCRIPT = `(function(){try{
var s=localStorage.getItem(${JSON.stringify(THEME_KEY)})||"system";
var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);
document.documentElement.setAttribute("data-theme",d?"dark":"light");
}catch(e){document.documentElement.setAttribute("data-theme","light");}})()`;

function apply(choice: ThemeChoice): void {
  const dark =
    choice === "dark" ||
    (choice === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

/**
 * localStorage as an external store. `storage` only fires in *other* tabs, so
 * writes here notify locally too. Reading through useSyncExternalStore rather
 * than an effect is what keeps the server render ("system") and the hydrated
 * client render consistent without a mismatch.
 */
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readChoice(): ThemeChoice {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

function serverChoice(): ThemeChoice {
  return "system";
}

const OPTIONS: { value: ThemeChoice; label: string; icon: string }[] = [
  { value: "light", label: "Light", icon: "M12 4v2m0 12v2m8-8h-2M6 12H4m13.7-5.7-1.4 1.4M7.7 16.3l-1.4 1.4m11.4 0-1.4-1.4M7.7 7.7 6.3 6.3" },
  { value: "system", label: "System", icon: "M3 5h18v11H3zM8 20h8" },
  { value: "dark", label: "Dark", icon: "M20 13.5A8 8 0 0 1 10.5 4a8 8 0 1 0 9.5 9.5" },
];

export function ThemeToggle() {
  const choice = useSyncExternalStore(subscribe, readChoice, serverChoice);

  // Only "system" should track the OS; an explicit choice must survive it.
  useEffect(() => {
    if (choice !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [choice]);

  function select(next: ThemeChoice) {
    localStorage.setItem(THEME_KEY, next);
    apply(next);
    for (const listener of listeners) listener();
  }

  return (
    <div
      className="flex items-center gap-0.5 rounded-lg border border-line bg-card p-0.5"
      role="group"
      aria-label="Colour theme"
    >
      {OPTIONS.map((option) => {
        const on = choice === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => select(option.value)}
            aria-pressed={on}
            title={option.label}
            className={`rounded-md p-1.5 transition-colors ${
              on ? "bg-inset text-ink" : "text-subtle hover:text-ink"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {option.value === "light" ? <circle cx="12" cy="12" r="3.5" /> : null}
              <path d={option.icon} />
            </svg>
            <span className="sr-only">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
