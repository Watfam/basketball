"use client";

import { useState, type ReactNode } from "react";
import { Sheet } from "@/components/ui/sheet";
import { GLOSSARY, TABLE_GUIDE, type Entry } from "@/lib/stats/glossary";
import { haptic } from "@/lib/haptics";
import { useStatsFrame } from "./stats-frame";

function EntryBody({ e }: { e: Entry }) {
  return (
    <div className="space-y-2 pb-1">
      <p className="text-[15px] leading-relaxed text-foreground">{e.plain}</p>
      {e.formula && (
        <p className="rounded-lg bg-raised px-3 py-2 text-xs font-semibold text-foreground-dim">
          <span className="font-extrabold uppercase tracking-wide text-foreground-mute">How it is figured </span>
          {e.formula}
        </p>
      )}
      {e.guide && (
        <p className="text-sm leading-relaxed text-foreground-dim">
          <span className="font-extrabold">Rule of thumb: </span>
          {e.guide}
        </p>
      )}
    </div>
  );
}

/** A stat label that opens its plain-language definition when tapped. */
export function Term({ k, children, className = "" }: { k: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const e = GLOSSARY[k];
  const frame = useStatsFrame();
  if (!e) return <>{children}</>;
  if (frame) {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        className={`term ${className}`}
        onClick={() => {
          haptic("tap");
          frame.openGuide(k);
        }}
      >
        {children}
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(ev) => {
          haptic("tap");
          setOpener(ev.currentTarget);
          setOpen(true);
        }}
        className={`cursor-help [font:inherit] [letter-spacing:inherit] [text-transform:inherit] underline decoration-dotted decoration-foreground-mute/70 underline-offset-[5px] ${className}`}
      >
        {children}
      </button>
      {open && (
        <Sheet title={e.name} onClose={() => setOpen(false)} opener={opener}>
          <EntryBody e={e} />
        </Sheet>
      )}
    </>
  );
}

/** A "Stat guide" button that lists every stat in a table with what it means. */
export function GuideButton({ keys = TABLE_GUIDE, label = "Stat guide" }: { keys?: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const frame = useStatsFrame();
  if (frame) {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        className="gbtn"
        onClick={() => {
          haptic("tap");
          frame.openGuide(keys[0]);
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(ev) => {
          haptic("tap");
          setOpener(ev.currentTarget);
          setOpen(true);
        }}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[11px] font-extrabold uppercase tracking-wide text-foreground-dim hover:border-line-strong"
      >
        <span aria-hidden className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px] leading-none">?</span>
        {label}
      </button>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)} opener={opener}>
          <dl className="space-y-4 pb-1">
            {keys.map((k) => {
              const e = GLOSSARY[k];
              return e ? (
                <div key={k}>
                  <dt className="text-sm font-extrabold text-foreground">{e.name}</dt>
                  <dd className="mt-0.5">
                    <EntryBody e={e} />
                  </dd>
                </div>
              ) : null;
            })}
          </dl>
        </Sheet>
      )}
    </>
  );
}
