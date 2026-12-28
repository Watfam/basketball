import Link from "next/link";
import { cx } from "@/components/ui/cx";

const TABS = [
  { key: "games", label: "Games", path: "" },
  { key: "clips", label: "Clips", path: "/clips" },
  { key: "reels", label: "Reels", path: "/reels" },
] as const;

export function FilmHeader() {
  return (
    <div>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">Team</p>
      <h1 className="font-display mt-1.5 text-3xl uppercase leading-none tracking-wide text-foreground">Film</h1>
    </div>
  );
}

export function FilmTabs({ teamId, current }: { teamId: string; current: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Film sections" className="flex gap-1 rounded-full border border-line bg-surface p-1">
      {TABS.map((t) => {
        const href = `/teams/${teamId}/film${t.path}`;
        const className = cx(
          "flex min-h-9 flex-1 items-center justify-center rounded-full text-xs font-extrabold uppercase tracking-[0.1em]",
          t.key === current ? "bg-accent text-on-accent" : "text-foreground-dim",
        );
        // Clips embeds a YouTube player, which a cross-origin-isolated page would block; a plain anchor forces
        // the full page load that gives it the right headers (see next.config.ts), so this tab skips the router.
        return t.key === "clips" ? (
          <a key={t.key} href={href} aria-current={t.key === current ? "page" : undefined} className={className}>
            {t.label}
          </a>
        ) : (
          <Link key={t.key} href={href} aria-current={t.key === current ? "page" : undefined} className={className}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
