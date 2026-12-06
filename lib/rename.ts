import type { SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"

export type RenameResult = { ok: true; title: string } | { ok: false; message: string }

/**
 * Rename a note through the autosave's exclusive slot, so no content save races it with the same
 * `updatedAt`; the autosave moves its expectation (and shows the conflict bar on a conflict).
 */
export async function renameNote(
  deps: {
    runExclusive(write: (expectedUpdatedAt: string) => Promise<SaveResult>): Promise<SaveResult>
    save(title: string, expectedUpdatedAt: string): Promise<SaveResult>
  },
  title: string,
): Promise<RenameResult> {
  let r: SaveResult
  try {
    r = await deps.runExclusive((expected) => deps.save(title, expected))
  } catch {
    return { ok: false, message: UNREACHABLE }
  }
  return r.ok ? { ok: true, title: r.title } : { ok: false, message: r.message }
}
