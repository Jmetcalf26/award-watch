import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";

import { ButtonLink } from "./ui/primitives";
import { Nav, THEME_SCRIPT, ThemeToggle } from "./ui/shell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Award Watch",
    template: "%s · Award Watch",
  },
  description: "Award flight search, watches, and price history",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // suppressHydrationWarning: the inline script below sets data-theme
      // before React hydrates, so the server markup will not match here.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-page/85 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-7xl items-center gap-4 px-5 py-2.5">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2 font-semibold tracking-tight"
            >
              <Mark />
              <span className="hidden sm:inline">Award Watch</span>
            </Link>

            <div className="mx-auto">
              <Nav />
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <ButtonLink href="/watches/new" variant="primary" size="sm">
                New watch
              </ButtonLink>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-8">
          {children}
        </main>

        <footer className="border-t border-line">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-5 py-4 text-xs text-subtle">
            <p>
              Award data from seats.aero. Times shown are local to each airport.
            </p>
            <p>Single user, localhost only.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}

/** Wordmark glyph: a step in a price line, which is what this app records. */
function Mark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 17h5V9h5V5h8" />
    </svg>
  );
}
