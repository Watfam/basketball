import Link from "next/link";
import type { ReactNode } from "react";
import type { FlowPoint } from "@/lib/stats/game";
import { Eyebrow } from "@/components/ui/card";
import { Term } from "./term";

export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "No date";

export function ResultPill({ result, className = "" }: { result: "W" | "L" | "T"; className?: string }) {
  const tone = result === "W" ? "bg-[var(--data-positive)]/15 text-[var(--data-positive)]" : result === "L" ? "bg-red-500/10 text-danger" : "bg-raised text-foreground-mute";
  return <span className={`inline-flex min-w-6 justify-center rounded-md px-1.5 py-0.5 text-[11px] font-extrabold ${tone} ${className}`}>{result}</span>;
}

export function Section({ eyebrow, title, children, aside }: { eyebrow?: string; title?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-2.5">
      {(eyebrow || title) && (
        <div className="flex items-end justify-between gap-3">
          <div>
            {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
            {title && <h2 className="font-display text-xl uppercase leading-none tracking-wide text-foreground">{title}</h2>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function TabLinks({ tabs, active }: { tabs: { key: string; label: string; href: string }[]; active: string }) {
  return (
    <nav aria-label="Stats sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={`flex min-h-10 shrink-0 items-center rounded-full px-4 text-xs font-extrabold uppercase tracking-[0.08em] transition-colors ${
            active === t.key ? "bg-foreground text-background" : "border border-line bg-surface text-foreground-dim hover:border-line-strong"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** A small win-chance trace for a game card. */
export function Spark({ flow, w = 96, h = 30 }: { flow: FlowPoint[]; w?: number; h?: number }) {
  const d = flow.map((p, i) => `${i ? "L" : "M"}${(p.t * w).toFixed(1)},${(h - p.wp * h).toFixed(1)}`).join("");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0">
      <line x1={0} x2={w} y1={h / 2} y2={h / 2} style={{ stroke: "var(--line-strong)" }} strokeDasharray="2 2" />
      <path d={d} fill="none" strokeWidth={1.8} strokeLinejoin="round" style={{ stroke: "var(--accent)" }} />
    </svg>
  );
}

export function NotReady({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface/60 px-5 py-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">One step left</p>
      <h3 className="mt-2 text-base font-bold text-foreground">Stats are not switched on yet</h3>
      <p className="mt-1 text-sm text-foreground-dim">{message}</p>
    </div>
  );
}

export function StatTile({ label, value, sub, term }: { label: string; value: string; sub?: string; term?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">{term ? <Term k={term}>{label}</Term> : label}</p>
      <p className="font-display text-2xl leading-tight text-foreground tabular-nums">{value}</p>
      {sub && <p className="text-[11px] font-semibold text-foreground-mute">{sub}</p>}
    </div>
  );
}
