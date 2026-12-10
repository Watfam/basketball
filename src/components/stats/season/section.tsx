import type { ReactNode } from "react";

/** A ruled section with a display heading and a one-line note, the unit every season tab is built from. */
export function Section({ id, title, note, first, children }: { id?: string; title: string; note?: ReactNode; first?: boolean; children: ReactNode }) {
  return (
    <section className={`sx${first ? " first" : ""}`} id={id}>
      <div className="sx-h">
        <h2>{title}</h2>
        {note ? <p className="note">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function SubHead({ title, note }: { title: string; note?: ReactNode }) {
  return (
    <div className="sub-h">
      <h3>{title}</h3>
      {note ? <p className="note">{note}</p> : null}
    </div>
  );
}

export const tabHref = (base: string, tab: string) => (tab === "overview" ? base : `${base}?tab=${tab}`);
