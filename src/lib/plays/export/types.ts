import type { Frame } from "../types";
import type { PlayCategory } from "../category";
import type { PhilosophyPillar } from "../philosophy";
import type { BookOptions } from "./book";

/** A play's broad "set type" for the export's filter bar — the one axis that's 100% reliable off existing data (category), unlike man-vs-zone (see DefenseType below). */
export type SetType = "blobSlob" | "other";

/**
 * Man-vs-zone, derived from the play's own category first, then its `vs` text, falling back to
 * `null` when neither says — about a fifth of the library (plain BLOB/SLOB shapes, late-game calls,
 * a couple of defensive concepts) genuinely isn't drawn against one specific defense. A `null` play
 * is shown under either filter rather than hidden, since excluding it would be a false negative, not
 * a correct exclusion.
 */
export type DefenseType = "man" | "zone" | null;

export type ExportPlay = {
  id: string;
  name: string;
  category: PlayCategory;
  categoryLabel: string;
  setType: SetType;
  defenseType: DefenseType;
  vs: string;
  about: string;
  keys: string[];
  frames: Frame[];
};

export type ExportData = {
  generatedAt: string;
  team: { name: string; subtitle: string; logoDataUri: string; navy: string; gold: string; silver: string; paper: string; stripe: string };
  plays: ExportPlay[];
  /**
   * The PDF's own front-matter page, before any play. Three states: omitted (not applicable — only
   * the PDF route ever sets this) falls back to the hardcoded defaults; an array renders that content
   * (a team's saved override, or the defaults); `null` means the page was explicitly left out of this
   * export and must not render at all.
   */
  philosophy?: PhilosophyPillar[] | null;
  /** Layout and what to include; the PDF falls back to the one-play-per-page default. */
  options?: BookOptions;
};
