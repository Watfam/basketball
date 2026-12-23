"use server";

/** Builds a playbook export and saves it as a shareable link a coach can send to anyone — see build-export.ts for the actual logic. */

import { createPlaybookExportLink } from "@/lib/plays/export/build-export";

export async function createPlaybookExportLinkAction(
  teamId: string,
  playIds: string[],
  hideDefenseIds: string[] = [],
  include: { notes: boolean; keys: boolean; about: boolean } = { notes: true, keys: true, about: true },
): Promise<{ url: string } | { error: string }> {
  return createPlaybookExportLink(teamId, playIds, hideDefenseIds, include);
}
