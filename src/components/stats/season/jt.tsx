/** A player's jersey number as a small tile. */
export function Jt({ jersey, name, sm, pick }: { jersey: string; name?: string; sm?: boolean; pick?: boolean }) {
  return (
    <span className={`jt${sm ? " sm" : ""}${pick ? " pick" : ""}`} title={name}>
      {jersey}
    </span>
  );
}
