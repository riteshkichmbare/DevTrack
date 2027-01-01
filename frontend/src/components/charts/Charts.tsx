import { useState, type MouseEvent } from 'react';
import { formatCount } from '@/lib/format';
import { useAppear, useCountUp } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { ChartTooltip, percent, Swatch, useElementWidth } from './ChartTooltip';

/*
 * DevTrack's charts: hand-drawn SVG so they follow the theme (accent, light and dark) through CSS
 * variables. Every chart names its items in text next to the marks, so colour never carries
 * meaning alone, and each has a screen-reader table or list.
 */

// --- Radial bars: completion per project ---------------------------------------------------------

/** short: shown on the ring when the label is too long to fit (a project key). */
export type RingItem = { id: string; label: string; short?: string; done: number; total: number; color?: string };

const RING_SWEEP = 270; // 100% = three quarters of a circle, leaving the top-left free for labels
const RING_STROKE = 9;
const RING_GAP = 9;
const RING_OUTER = 104;

/**
 * Concentric three-quarter rings, one per project (outermost first), each named at its start.
 * Length = share of the project's tasks that are completed.
 */
export function RadialRings({ items }: { items: RingItem[] }) {
  const on = useAppear();
  const [active, setActive] = useState<string | null>(null);
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const [tip, setTip] = useState<{ x: number; y: number; item: RingItem } | null>(null);
  const size = RING_OUTER * 2 + RING_STROKE + 4;
  const c = size / 2;

  const move = (e: MouseEvent, item: RingItem) => {
    const box = wrapRef.current!.getBoundingClientRect();
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, item });
    setActive(item.id);
  };

  return (
    <div ref={wrapRef} className="relative mx-auto w-full max-w-[18rem]" onMouseLeave={() => (setTip(null), setActive(null))}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full" role="img" aria-label="Completion per project">
        {items.map((item, i) => {
          const r = RING_OUTER - i * (RING_STROKE + RING_GAP);
          const pct = percent(item.done, item.total);
          const arc = (pct / 100) * RING_SWEEP;
          const dimmed = active !== null && active !== item.id;
          const name =
            item.label.length <= 11 ? item.label : (item.short ?? `${item.label.slice(0, 10)}…`);
          return (
            <g key={item.id} className="transition-opacity" style={{ opacity: dimmed ? 0.35 : 1 }}>
              {/* track */}
              <circle
                cx={c}
                cy={c}
                r={r}
                fill="none"
                stroke="var(--chart-track)"
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                pathLength={360}
                strokeDasharray={`${RING_SWEEP} 360`}
                transform={`rotate(-90 ${c} ${c})`}
              />
              {arc > 0 && (
                <circle
                  cx={c}
                  cy={c}
                  r={r}
                  fill="none"
                  stroke={item.color ?? 'var(--primary)'}
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  pathLength={360}
                  strokeDasharray={`${on ? arc : 0} 360`}
                  transform={`rotate(-90 ${c} ${c})`}
                  style={{ transition: `stroke-dasharray 1000ms cubic-bezier(0.22, 1, 0.36, 1) ${i * 90}ms` }}
                />
              )}
              {/* a wider invisible ring, so the hover target is bigger than the mark */}
              <circle
                cx={c}
                cy={c}
                r={r}
                fill="none"
                stroke="transparent"
                strokeWidth={RING_STROKE + RING_GAP}
                pathLength={360}
                strokeDasharray={`${RING_SWEEP} 360`}
                transform={`rotate(-90 ${c} ${c})`}
                pointerEvents="stroke"
                onMouseMove={(e) => move(e, item)}
              />
              <text
                x={c - 8}
                y={c - r + 4}
                textAnchor="end"
                className="fill-muted-foreground text-[11px] font-medium"
                onMouseMove={(e) => move(e, item)}
              >
                {name} <tspan className="fill-foreground font-semibold">{pct}%</tspan>
              </text>
            </g>
          );
        })}
      </svg>
      {tip && (
        <ChartTooltip x={tip.x} y={tip.y} containerWidth={width}>
          <p className="font-semibold">{tip.item.label}</p>
          <p className="text-muted-foreground">
            {tip.item.done} of {tip.item.total} tasks done ({percent(tip.item.done, tip.item.total)}%)
          </p>
        </ChartTooltip>
      )}
      <ul className="sr-only">
        {items.map((item) => (
          <li key={item.id}>
            {item.label}: {item.done} of {item.total} tasks done
          </li>
        ))}
      </ul>
    </div>
  );
}

// --- Donut: tasks by status ----------------------------------------------------------------------

export type Slice = { id: string; label: string; value: number; color: string };

const DONUT_R = 74;
const DONUT_STROKE = 14;
const DONUT_GAP = 1.6; // degrees of surface between slices

/** A donut with the total (or the hovered slice) in the middle and a legend with counts. */
export function DonutChart({ slices, centerLabel }: { slices: Slice[]; centerLabel: string }) {
  const on = useAppear();
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((n, s) => n + s.value, 0);
  const totalShown = useCountUp(total);
  const shown = slices.filter((s) => s.value > 0);
  const size = (DONUT_R + DONUT_STROKE / 2) * 2 + 4;
  const c = size / 2;
  const hovered = shown.find((s) => s.id === active);
  const gap = shown.length > 1 ? DONUT_GAP : 0;

  let start = 0;
  const arcs = shown.map((s) => {
    const sweep = (s.value / total) * 360;
    const arc = { ...s, start: start + gap / 2, sweep: Math.max(sweep - gap, 0.5) };
    start += sweep;
    return arc;
  });

  return (
    <div className="flex flex-col items-center gap-5 2xl:flex-row">
      <div className="relative w-44 shrink-0" onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full" role="img" aria-label="Tasks by status">
          <circle cx={c} cy={c} r={DONUT_R} fill="none" stroke="var(--chart-track)" strokeWidth={DONUT_STROKE} />
          {arcs.map((a) => (
            <circle
              key={a.id}
              cx={c}
              cy={c}
              r={DONUT_R}
              fill="none"
              stroke={a.color}
              strokeWidth={active === a.id ? DONUT_STROKE + 4 : DONUT_STROKE}
              pathLength={360}
              strokeDasharray={`${on ? a.sweep : 0} 360`}
              transform={`rotate(${a.start - 90} ${c} ${c})`}
              pointerEvents="stroke"
              className="cursor-pointer"
              style={{
                opacity: active && active !== a.id ? 0.4 : 1,
                transition: 'stroke-dasharray 1000ms cubic-bezier(0.22, 1, 0.36, 1), stroke-width 150ms ease, opacity 150ms ease',
              }}
              onMouseEnter={() => setActive(a.id)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-[1.75rem] font-semibold tracking-[-0.03em] tabular-nums">{formatCount(hovered ? hovered.value : totalShown)}</p>
            <p className="max-w-24 text-xs text-muted-foreground">{hovered ? hovered.label : centerLabel}</p>
          </div>
        </div>
      </div>
      <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-sm 2xl:grid-cols-1" aria-label="Tasks by status">
        {slices.map((s) => (
          <li
            key={s.id}
            className={cn('flex items-center gap-2 rounded-lg px-1.5 py-0.5 transition-colors', active === s.id && 'bg-muted')}
            onMouseEnter={() => s.value > 0 && setActive(s.id)}
            onMouseLeave={() => setActive(null)}
          >
            <Swatch color={s.color} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.label}</span>
            <span className="font-semibold tabular-nums">{formatCount(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// --- Area: completed per day ---------------------------------------------------------------------

/**
 * A smooth path through the points that never overshoots them (monotone cubic, Fritsch-Carlson),
 * so a day with 0 never dips below the baseline.
 */
function smoothPath(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const n = pts.length;
  const dx = pts.slice(1).map(([x], i) => x - pts[i]![0]);
  const slope = pts.slice(1).map(([, y], i) => (y - pts[i]![1]) / dx[i]!);
  const tan = pts.map((_, i) => {
    if (i === 0) return slope[0]!;
    if (i === n - 1) return slope[n - 2]!;
    const a = slope[i - 1]!;
    const b = slope[i]!;
    return a * b <= 0 ? 0 : (3 * (dx[i - 1]! + dx[i]!)) / ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b);
  });
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    const h = dx[i]! / 3;
    d += ` C${x0 + h},${y0 + tan[i]! * h} ${x1 - h},${y1 - tan[i + 1]! * h} ${x1},${y1}`;
  }
  return d;
}

const dayLabel = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Daily counts as a soft area with a 2px line; hover shows a crosshair and the day's count. */
export function AreaTrend({ points, unit }: { points: { date: string; count: number }[]; unit: [string, string] }) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const [index, setIndex] = useState<number | null>(null);
  const height = 190;
  const pad = { top: 14, right: 8, bottom: 26, left: 26 };
  const innerW = Math.max(width - pad.left - pad.right, 10);
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...points.map((p) => p.count));
  const top = max <= 4 ? max : Math.ceil(max / 2) * 2; // a round-ish top gridline
  const x = (i: number) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / top) * innerH;

  const line = smoothPath(points.map((p, i) => [Number(x(i).toFixed(1)), Number(y(p.count).toFixed(1))]));
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ticks = [0, Math.round(top / 2), top].filter((v, i, a) => a.indexOf(v) === i);
  const labelAt = [0, Math.floor((points.length - 1) / 2), points.length - 1];

  const onMove = (e: MouseEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const rel = (e.clientX - box.left) / box.width;
    setIndex(Math.min(points.length - 1, Math.max(0, Math.round(rel * (points.length - 1)))));
  };

  const current = index !== null ? points[index] : null;
  const total = points.reduce((n, p) => n + p.count, 0);

  return (
    <div ref={wrapRef} className="relative w-full">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${total} ${total === 1 ? unit[0] : unit[1]} in the last ${points.length} days`}>
          <defs>
            <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.14} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={t === 0 ? undefined : '3 4'} />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
                {t}
              </text>
            </g>
          ))}
          {labelAt.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={height - 6}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              className="fill-muted-foreground text-[10px]"
            >
              {i === points.length - 1 ? 'Today' : dayLabel.format(new Date(points[i]!.date))}
            </text>
          ))}
          <g className="chart-reveal">
            <path d={area} fill="url(#trend-fill)" />
            <path d={line} fill="none" stroke="var(--primary)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          </g>
          {current && index !== null && (
            <g pointerEvents="none">
              <line x1={x(index)} x2={x(index)} y1={pad.top} y2={y(0)} stroke="var(--muted-foreground)" strokeOpacity={0.4} />
              <circle cx={x(index)} cy={y(current.count)} r={3.5} fill="var(--primary)" stroke="var(--card)" strokeWidth={2} />
            </g>
          )}
          <rect
            x={pad.left}
            y={pad.top}
            width={innerW}
            height={innerH}
            fill="transparent"
            onMouseMove={onMove}
            onMouseLeave={() => setIndex(null)}
          />
        </svg>
      )}
      {current && index !== null && (
        <ChartTooltip x={x(index)} y={y(current.count)} containerWidth={width}>
          <p className="text-muted-foreground">{fullDay.format(new Date(current.date))}</p>
          <p className="font-semibold">
            {current.count} {current.count === 1 ? unit[0] : unit[1]}
          </p>
        </ChartTooltip>
      )}
      <table className="sr-only">
        <caption>Completed tasks per day</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{p.date}</th>
              <td>{p.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Horizontal bars: open tasks per person -----------------------------------------------------

export type BarItem = { id: string; label: string; value: number; muted?: boolean };

/** A ranked list of thin bars with the name above and the count at the end. */
export function BarList({ items }: { items: BarItem[] }) {
  const on = useAppear();
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item.id} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className={cn('truncate', item.muted && 'text-muted-foreground')}>{item.label}</span>
            <span className="text-muted-foreground tabular-nums">{formatCount(item.value)}</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-chart-track">
            <div
              className="h-full rounded-full transition-[width] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: `${on ? (item.value / max) * 100 : 0}%`,
                background: item.muted
                  ? 'repeating-linear-gradient(135deg, var(--muted-foreground) 0 3px, transparent 3px 6px)'
                  : 'var(--primary)',
                opacity: item.muted ? 0.45 : 1,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

// --- Segmented bar: shares of one whole ---------------------------------------------------------

/** One rounded bar split into parts (2px gaps), with a legend of names, counts and shares. */
export function SegmentedBar({ parts, ariaLabel }: { parts: Slice[]; ariaLabel: string }) {
  const [active, setActive] = useState<string | null>(null);
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-sm bg-chart-track" role="img" aria-label={ariaLabel}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <div
              key={p.id}
              className="h-full transition-opacity first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(p.value / total) * 100}%`, background: p.color, opacity: active && active !== p.id ? 0.35 : 1 }}
              onMouseEnter={() => setActive(p.id)}
              onMouseLeave={() => setActive(null)}
              title={`${p.label}: ${formatCount(p.value)}`}
            />
          ))}
      </div>
      <ul className="grid grid-cols-2 gap-2">
        {parts.map((p) => (
          <li
            key={p.id}
            className={cn('flex flex-col gap-0.5 rounded-lg border px-3 py-2 transition-colors', active === p.id && 'bg-muted')}
            onMouseEnter={() => p.value > 0 && setActive(p.id)}
            onMouseLeave={() => setActive(null)}
          >
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Swatch color={p.color} />
              {p.label}
            </span>
            <span className="text-lg font-semibold tracking-[-0.02em] tabular-nums">
              {formatCount(p.value)}
              <span className="ml-1 text-xs font-medium text-muted-foreground">{percent(p.value, total)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// --- Gauge: one share as a half circle ----------------------------------------------------------

/** A half-circle gauge with the percentage in the middle. */
export function Gauge({ value, total, caption, color }: { value: number; total: number; caption: string; color?: string }) {
  const on = useAppear();
  const pct = percent(value, total);
  const pctShown = useCountUp(pct);
  const r = 86;
  const stroke = 12;
  const w = r * 2 + stroke + 4;
  const h = r + stroke / 2 + 6;
  const cx = w / 2;
  const cy = r + stroke / 2 + 2;
  const d = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  return (
    <div className="relative mx-auto w-full max-w-[16rem]">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`${pct}% ${caption}`}>
        <path d={d} fill="none" stroke="var(--chart-track)" strokeWidth={stroke} strokeLinecap="round" />
        {pct > 0 && (
          <path
            d={d}
            fill="none"
            stroke={color ?? 'var(--primary)'}
            strokeWidth={stroke}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${on ? pct : 0} 100`}
            style={{ transition: 'stroke-dasharray 1000ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="text-[2.1rem] font-semibold tracking-[-0.035em] tabular-nums">{pctShown}%</p>
        <p className="text-xs text-muted-foreground">
          {formatCount(value)} of {formatCount(total)} {caption}
        </p>
      </div>
    </div>
  );
}

// --- Columns: counts per category ---------------------------------------------------------------

/** Vertical columns with the count on top and the name underneath. */
export function ColumnChart({ items, ariaLabel = 'Tasks by status' }: { items: Slice[]; ariaLabel?: string }) {
  const on = useAppear();
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex h-56 items-end gap-2 sm:gap-3" role="list" aria-label={ariaLabel}>
      {items.map((item) => (
        <div key={item.id} role="listitem" className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-sm text-muted-foreground tabular-nums">{formatCount(item.value)}</span>
          <div className="flex w-full max-w-12 flex-1 items-end">
            <div
              className="w-full rounded-t-[4px] transition-[height] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ height: on ? `${Math.max((item.value / max) * 100, item.value > 0 ? 3 : 0)}%` : '0%', background: item.color }}
            />
          </div>
          <div className="h-px w-full bg-border" />
          <span className="line-clamp-2 h-7 w-full text-center text-[11px] leading-tight [overflow-wrap:normal] [word-break:keep-all] text-muted-foreground">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}
