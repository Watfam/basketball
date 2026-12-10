import type { CSSProperties } from "react";

/** A player's jersey number as a small tile; `tint` colours it (a CSS colour such as a heat value). */
export function Jt({ jersey, name, sm, pick, tint }: { jersey: string; name?: string; sm?: boolean; pick?: boolean; tint?: string }) {
  return (
    <span className={`jt${sm ? " sm" : ""}${pick ? " pick" : ""}`} title={name} style={tint ? ({ "--c": tint } as CSSProperties) : undefined}>
      {jersey}
    </span>
  );
}
