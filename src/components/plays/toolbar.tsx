"use client";

import { useState } from "react";
import { haptic } from "@/lib/haptics";
import { DEFENSE_LINE_TYPES, OFFENSE_MOVE_LINE_TYPES, BALL_LINE_TYPES } from "@/lib/plays/marks";
import type { LineColor, LineType } from "@/lib/plays/types";
import { LINE_COLOR_HEX, isBoardTool, type Tool } from "@/components/plays/play-court";

/** Which palette a line tool lives on; Move, Label, Sub in and Erase belong to neither. */
type Side = "offense" | "defense" | "board";

function sideOf(tool: Tool): Side | null {
  if (isBoardTool(tool)) return "board";
  const t = tool as LineType;
  if (DEFENSE_LINE_TYPES.includes(t)) return "defense";
  if (OFFENSE_MOVE_LINE_TYPES.includes(t) || BALL_LINE_TYPES.includes(t) || tool === "shot") return "offense";
  return null;
}

const OFFENSE_TOOLS: { key: Tool; label: string }[] = [
  { key: "move", label: "Move" },
  { key: "pass", label: "Pass" },
  { key: "handoff", label: "Handoff" },
  { key: "cut", label: "Cut" },
  { key: "dribble", label: "Dribble" },
  { key: "screen", label: "Screen" },
  { key: "shot", label: "Shot" },
  { key: "label", label: "Label" },
  { key: "sub", label: "Sub in" },
  { key: "erase", label: "Erase" },
];

const BOARD_TOOLS: { key: Tool; label: string }[] = [
  { key: "move", label: "Move" },
  { key: "cone", label: "Cone" },
  { key: "chair", label: "Chair" },
  { key: "coach", label: "Coach" },
  { key: "rack", label: "Balls" },
  { key: "marker", label: "Marker" },
  { key: "shadeRect", label: "Zone" },
  { key: "shadeCircle", label: "Circle" },
  { key: "label", label: "Label" },
  { key: "erase", label: "Erase" },
];

const DEFENSE_TOOLS: { key: Tool; label: string }[] = [
  { key: "move", label: "Move" },
  { key: "slide", label: "Slide" },
  { key: "closeout", label: "Closeout" },
  { key: "trap", label: "Jump / trap" },
  { key: "help", label: "Help" },
  { key: "recover", label: "Recover" },
  { key: "label", label: "Label" },
  { key: "erase", label: "Erase" },
];

function ToolIcon({ tool, className }: { tool: Tool; className?: string }) {
  const common = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (tool) {
    case "move":
      return (
        <svg {...common}>
          <path d="M12 3v18M3 12h18M6 8l-3 4 3 4M18 8l3 4-3 4M8 6l4-3 4 3M8 18l4 3 4-3" />
        </svg>
      );
    case "pass":
      return (
        <svg {...common}>
          <path d="M4 18 18 6" strokeDasharray="3 2.4" />
          <path d="M12 6h6v6" />
        </svg>
      );
    case "handoff":
      return (
        <svg {...common}>
          <path d="M4 18 18 6" />
          <path d="M12 6h6v6" />
          <circle cx="10" cy="12" r="3.4" fill="var(--background, #fff)" />
          <path d="M8.6 10.6v2.8M11.4 10.6v2.8M8.6 12h2.8" strokeWidth={1.3} />
        </svg>
      );
    case "shot":
      return (
        <svg {...common}>
          <path d="M3 19c3-1 7-6 10-11" strokeDasharray="0.1 3" strokeWidth={2.6} />
          <ellipse cx="17.5" cy="6.5" rx="3.8" ry="1.6" />
          <path d="M14.5 7.5l1.2 4M20.5 7.5l-1.2 4" />
        </svg>
      );
    case "label":
      return (
        <svg {...common}>
          <path d="M5 6h14M12 6v13M9 19h6" />
        </svg>
      );
    case "sub":
      return (
        <svg {...common}>
          <path d="M5 8h13l-3-3M19 16H6l3 3" />
        </svg>
      );
    case "cut":
      return (
        <svg {...common}>
          <path d="M4 18 18 6" />
          <path d="M12 6h6v6" />
        </svg>
      );
    case "dribble":
      return (
        <svg {...common}>
          <path d="M4 19 9 9l5 8 3-6 3 4" />
        </svg>
      );
    case "screen":
      return (
        <svg {...common}>
          <path d="M5 19 19 5" />
          <path d="M15.5 4.5 19 8" />
        </svg>
      );
    case "slide":
      return (
        <svg {...common}>
          <path d="M4 12h14" />
          <path d="M14 8l4 4-4 4" />
          <path d="M7 8v8M10 9v6" strokeWidth={1.2} />
        </svg>
      );
    case "closeout":
      return (
        <svg {...common}>
          <path d="M4 19 16 7" strokeWidth={3} />
          <path d="M11 6h7v7" />
        </svg>
      );
    case "trap":
      return (
        <svg {...common}>
          <path d="M4 5l8 7M4 19l8-7" />
          <circle cx="16" cy="12" r="3.2" />
        </svg>
      );
    case "help":
      return (
        <svg {...common}>
          <path d="M4 18 18 6" strokeDasharray="3 2.4" />
          <path d="M12 6h6v6" />
          <path d="M5 8c2-2 4-2 6 0" strokeWidth={1.2} />
        </svg>
      );
    case "recover":
      return (
        <svg {...common}>
          <path d="M19 6C9 6 6 11 6 17" strokeDasharray="0.1 3.2" strokeWidth={2.6} />
          <path d="M3 14l3 4 3-4" />
        </svg>
      );
    case "cone":
      return (
        <svg {...common}>
          <path d="M12 4 18 19H6Z" />
          <path d="M9.5 13h5" />
        </svg>
      );
    case "chair":
      return (
        <svg {...common}>
          <rect x="6" y="9" width="12" height="9" rx="1.5" />
          <path d="M6 6h12" strokeWidth={3} />
        </svg>
      );
    case "coach":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M15 9.5a4 4 0 1 0 0 5" />
        </svg>
      );
    case "rack":
      return (
        <svg {...common}>
          <rect x="3" y="14" width="18" height="5" rx="1.5" />
          <circle cx="7.5" cy="10" r="2.2" />
          <circle cx="12" cy="10" r="2.2" />
          <circle cx="16.5" cy="10" r="2.2" />
        </svg>
      );
    case "marker":
      return (
        <svg {...common}>
          <path d="M4 20c3-1 5-1 7-4l8-9-3-3-9 8c-3 2-3 4-3 8Z" />
        </svg>
      );
    case "shadeRect":
      return (
        <svg {...common}>
          <rect x="4" y="6" width="16" height="12" rx="1" strokeDasharray="3 2" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case "shadeCircle":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" strokeDasharray="3 2" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case "erase":
      return (
        <svg {...common}>
          <path d="M4 17 14 7l5 5-10 10H6Z" />
          <path d="M9 20H4" />
        </svg>
      );
  }
}

const INK_CHOICES: { key: LineColor; name: string }[] = [
  { key: "black", name: "Black" },
  { key: "offense", name: "Red" },
  { key: "defense", name: "Blue" },
];

export function Toolbar({ tool, onSelect, inkColor, onInkColor }: { tool: Tool; onSelect: (t: Tool) => void; inkColor?: LineColor; onInkColor?: (c: LineColor) => void }) {
  const [side, setSide] = useState<Side>(sideOf(tool) ?? "offense");
  // A tool picked from somewhere else (the player sheet) pulls the palette over to its side with it.
  const shown = sideOf(tool) ?? side;
  const TOOLS = shown === "defense" ? DEFENSE_TOOLS : shown === "board" ? BOARD_TOOLS : OFFENSE_TOOLS;
  return (
    <nav
      aria-label="Drawing tool"
      className="shrink-0 border-t border-line bg-background/95 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur"
    >
      <div className="mx-auto flex w-full max-w-lg gap-1.5 px-3 pt-1.5 pb-1 wide:px-3">
        {(["offense", "defense", "board"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={shown === k}
            onClick={() => {
              haptic("tap");
              setSide(k);
              const current = sideOf(tool);
              if (current && current !== k) onSelect("move");
            }}
            className={`flex-1 rounded-full border py-1 text-[10px] font-extrabold uppercase tracking-wide transition-colors ${
              shown === k ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-mute hover:text-foreground-dim"
            }`}
          >
            {k === "offense" ? "Offense" : k === "defense" ? "Defense" : "Board"}
          </button>
        ))}
      </div>
      {tool === "marker" && onInkColor && (
        <div className="mx-auto flex w-full max-w-lg items-center justify-center gap-3 px-3 pb-1" role="group" aria-label="Marker color">
          {INK_CHOICES.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-label={c.name}
              aria-pressed={inkColor === c.key}
              onClick={() => {
                haptic("tap");
                onInkColor(c.key);
              }}
              className={`h-6 w-6 rounded-full border-2 ${inkColor === c.key ? "border-accent ring-2 ring-accent/30" : "border-line-strong"}`}
              style={{ background: LINE_COLOR_HEX[c.key] }}
            />
          ))}
        </div>
      )}
      <div className="mx-auto grid w-full max-w-lg grid-cols-5 gap-x-1 gap-y-0 px-1.5 wide:grid-cols-2 wide:gap-1.5 wide:px-3">
        {TOOLS.map((t) => {
          const active = tool === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                haptic("tap");
                onSelect(t.key);
              }}
              aria-pressed={active}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1 wide:py-2.5 text-[10px] font-extrabold uppercase tracking-[0.04em] transition-colors ${
                active
                  ? t.key === "erase"
                    ? "bg-danger/10 text-danger"
                    : "bg-accent/10 text-accent"
                  : "text-foreground-mute hover:text-foreground-dim"
              }`}
            >
              <ToolIcon tool={t.key} className="h-5 w-5" />
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
