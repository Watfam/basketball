"use client";

import type { ReactNode } from "react";

const base = "min-h-9 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-accent";

export function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className={`${base} ${on ? "border-accent bg-accent text-white" : "border-line bg-surface text-foreground-dim hover:border-line-strong"}`}
    >
      {children}
    </button>
  );
}

/** A labelled row of chips. */
export function ChipRow({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <p className="mb-1.5 flex items-baseline gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-foreground-mute">
        {label}
        {hint && <span className="font-semibold normal-case tracking-normal">{hint}</span>}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

/** A joined set of exclusive options. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-lg border border-line bg-surface">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 shrink-0 whitespace-nowrap px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
            value === o.value ? "bg-foreground text-background" : "text-foreground-dim hover:bg-raised"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
