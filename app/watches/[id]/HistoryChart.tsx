"use client";

import { useId, useMemo, useState } from "react";

/**
 * Cheapest observed price over time.
 *
 * Step interpolation, not linear: an award price holds until it changes, so a
 * sloped segment would draw prices that never existed. The series is recorded
 * as a change log, which makes step-after the exact reconstruction.
 *
 * One series, so no legend — the heading names it. Colors are the validated
 * categorical slot 1 for each mode (light #2a78d6 on #ffffff, dark #3987e5 on
 * #171717); both clear the lightness band, chroma floor and 3:1 contrast. The
 * card surface is pinned to those two values in globals.css so the validation
 * still holds. Mode is keyed off [data-theme], not prefers-color-scheme, so
 * the chart follows the app's theme toggle rather than only the OS.
 */

export interface HistoryPoint {
  observedAt: string;
  miles: number;
}

const PAD = { top: 12, right: 16, bottom: 24, left: 52 };
const HEIGHT = 220;
const WIDTH = 720;

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) return [min];
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? magnitude * 10;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step / 2; value += step) {
    if (value >= min - step / 2) ticks.push(Math.round(value));
  }
  return ticks;
}

export function HistoryChart({ points }: { points: HistoryPoint[] }) {
  const clipId = useId();
  const [hover, setHover] = useState<number | null>(null);

  const model = useMemo(() => {
    if (points.length === 0) return null;

    const times = points.map((p) => Date.parse(p.observedAt));
    const values = points.map((p) => p.miles);
    const tMin = Math.min(...times);
    const tMax = Math.max(...times);
    const vMin = Math.min(...values);
    const vMax = Math.max(...values);

    const ticks = niceTicks(vMin, vMax);
    const yLo = Math.min(vMin, ticks[0] ?? vMin);
    const yHi = Math.max(vMax, ticks[ticks.length - 1] ?? vMax);

    const plotW = WIDTH - PAD.left - PAD.right;
    const plotH = HEIGHT - PAD.top - PAD.bottom;

    const x = (t: number) =>
      PAD.left + (tMax === tMin ? plotW / 2 : ((t - tMin) / (tMax - tMin)) * plotW);
    const y = (v: number) =>
      PAD.top + (yHi === yLo ? plotH / 2 : (1 - (v - yLo) / (yHi - yLo)) * plotH);

    const coords = points.map((p, i) => ({
      cx: x(times[i] as number),
      cy: y(p.miles),
      ...p,
    }));

    // Step-after: hold the previous value across, then drop to the new one.
    let path = `M ${coords[0]?.cx} ${coords[0]?.cy}`;
    for (let i = 1; i < coords.length; i += 1) {
      path += ` L ${coords[i]?.cx} ${coords[i - 1]?.cy} L ${coords[i]?.cx} ${coords[i]?.cy}`;
    }

    return { coords, path, ticks, y, plotW };
  }, [points]);

  if (!model) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong px-6 py-10 text-center">
        <p className="text-sm font-medium">No history yet</p>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">
          Each check records only what changed, so the series builds as prices
          move.
        </p>
      </div>
    );
  }

  const { coords, path, ticks, y } = model;
  const active = hover === null ? null : coords[hover];

  return (
    <div className="viz-root relative rounded-xl border border-line bg-card p-3 shadow-card">
      <style>{`
        .viz-root {
          --series-1: #2a78d6;
          --grid: #e1e0d9;
          --axis: #c3c2b7;
          --muted: #898781;
          --surface-1: #ffffff;
        }
        [data-theme="dark"] .viz-root {
          --series-1: #3987e5;
          --grid: #2c2c2a;
          --axis: #383835;
          --surface-1: #171717;
        }
      `}</style>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label={`Cheapest award price over time, ${coords.length} observations`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const svgX = ((event.clientX - rect.left) / rect.width) * WIDTH;
          let nearest = 0;
          for (let i = 1; i < coords.length; i += 1) {
            const a = Math.abs((coords[i]?.cx ?? 0) - svgX);
            const b = Math.abs((coords[nearest]?.cx ?? 0) - svgX);
            if (a < b) nearest = i;
          }
          setHover(nearest);
        }}
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              x={PAD.left}
              y={PAD.top}
              width={WIDTH - PAD.left - PAD.right}
              height={HEIGHT - PAD.top - PAD.bottom}
            />
          </clipPath>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--grid)"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={y(tick) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--muted)"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {Math.round(tick / 1000)}k
            </text>
          </g>
        ))}

        <line
          x1={PAD.left}
          x2={WIDTH - PAD.right}
          y1={HEIGHT - PAD.bottom}
          y2={HEIGHT - PAD.bottom}
          stroke="var(--axis)"
          strokeWidth={1}
        />

        <path
          d={path}
          fill="none"
          stroke="var(--series-1)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          clipPath={`url(#${clipId})`}
        />

        {coords.length === 1 ? (
          <circle cx={coords[0]?.cx} cy={coords[0]?.cy} r={4} fill="var(--series-1)" />
        ) : null}

        {active ? (
          <g>
            <line
              x1={active.cx}
              x2={active.cx}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              stroke="var(--axis)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            {/* 2px surface ring so the marker reads over the line it sits on. */}
            <circle cx={active.cx} cy={active.cy} r={6} fill="var(--surface-1)" />
            <circle cx={active.cx} cy={active.cy} r={4} fill="var(--series-1)" />
          </g>
        ) : null}

        <text
          x={PAD.left}
          y={HEIGHT - 6}
          fontSize={11}
          fill="var(--muted)"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {coords[0]?.observedAt.slice(0, 10)}
        </text>
        <text
          x={WIDTH - PAD.right}
          y={HEIGHT - 6}
          textAnchor="end"
          fontSize={11}
          fill="var(--muted)"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {coords[coords.length - 1]?.observedAt.slice(0, 10)}
        </text>
      </svg>

      <div className="mt-1 h-9 text-xs">
        {active ? (
          <p className="numeric">
            <strong>{active.miles.toLocaleString("en-US")} mi</strong>
            <span className="ml-2 text-muted">
              {active.observedAt.replace("T", " ").slice(0, 16)}Z
            </span>
          </p>
        ) : (
          <p className="text-subtle">
            Hover for a reading. The line steps because an award price holds
            until it changes.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Dashboard glyph. Deliberately decorative and aria-hidden: it carries no value
 * that is not already stated as text beside it, and a hover target this small
 * would be worse than the number it summarises.
 */
export function Sparkline({ points }: { points: HistoryPoint[] }) {
  if (points.length < 2) return null;

  const values = points.map((p) => p.miles);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const w = 96;
  const h = 24;

  const x = (i: number) => (i / (points.length - 1)) * w;
  const y = (v: number) => (max === min ? h / 2 : (1 - (v - min) / (max - min)) * (h - 4) + 2);

  let d = `M 0 ${y(values[0] as number)}`;
  for (let i = 1; i < values.length; i += 1) {
    d += ` L ${x(i)} ${y(values[i - 1] as number)} L ${x(i)} ${y(values[i] as number)}`;
  }

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" className="viz-root">
      <style>{`.viz-root { --series-1: #2a78d6; } [data-theme="dark"] .viz-root { --series-1: #3987e5; }`}</style>
      <path d={d} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}
