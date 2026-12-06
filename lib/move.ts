import type { SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"

export type MoveResult = { ok: true; folder: string } | { ok: false; message: string }

/**
 * Move a note to another folder through the autosave's exclusive slot (like `renameNote`), so no
 * content save races it with the same `updatedAt` and the autosave's expectation follows.
 */
export async function moveNote(
  deps: {
    runExclusive(write: (expectedUpdatedAt: string) => Promise<SaveResult>): Promise<SaveResult>
    save(folder: string, expectedUpdatedAt: string): Promise<SaveResult>
  },
  folder: string,
): Promise<MoveResult> {
  let r: SaveResult
  try {
    r = await deps.runExclusive((expected) => deps.save(folder, expected))
  } catch {
    return { ok: false, message: UNREACHABLE }
  }
  return r.ok ? { ok: true, folder: r.folder } : { ok: false, message: r.message }
}
