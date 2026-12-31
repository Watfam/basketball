/** The database work for library plays permanently removed from the shared library, for every team, against any hoops-scoped client. */

export type HoopsDb = { from: (table: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export const NOT_READY =
  "Deleting a library play needs a database update (migration 0050) that has not been applied yet. Nothing was changed.";

function friendly(message: string): string {
  return /row-level security|permission denied|relation .*play_library_deletes.* does not exist/i.test(message) ? NOT_READY : message;
}

/** Every library play id deleted for every team. Empty (not an error) until migration 0050 is applied, so the playbook keeps working. */
export async function getDeletedLibraryIds(hoops: HoopsDb): Promise<string[]> {
  const { data } = await hoops.from("play_library_deletes").select("library_play_id");
  return ((data ?? []) as Array<{ library_play_id: string }>).map((r) => r.library_play_id);
}

/** Permanently removes library plays from every team's view. Soft delete only — src/lib/plays/library.ts is never touched, so this is reversible by deleting the row. */
export async function deleteLibraryPlays(hoops: HoopsDb, libraryPlayIds: string[]): Promise<{ error: string | null }> {
  const ids = [...new Set(libraryPlayIds.filter(Boolean))];
  if (!ids.length) return { error: "Pick at least one play." };
  const { error } = await hoops.from("play_library_deletes").upsert(
    ids.map((id) => ({ library_play_id: id })),
    { onConflict: "library_play_id" }
  );
  return { error: error ? friendly(error.message) : null };
}

export async function restoreLibraryPlays(hoops: HoopsDb, libraryPlayIds: string[]): Promise<{ error: string | null }> {
  const ids = [...new Set(libraryPlayIds.filter(Boolean))];
  if (!ids.length) return { error: "Pick at least one play." };
  const { error } = await hoops.from("play_library_deletes").delete().in("library_play_id", ids);
  return { error: error ? friendly(error.message) : null };
}
