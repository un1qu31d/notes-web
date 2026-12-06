import type { SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"


export type RenameResult = { ok: true; title: string } | { ok: false; message: string }

/**
 * Rename a note without racing its autosave: wait for any content save, send the title against the
 * autosave's current `updatedAt`, then move that expectation (and this tab's memory) to the
 * `updatedAt` the rename produced. A conflict or a deleted note shows the conflict bar.
 */
export async function renameNote(
  deps: {
    flush(): Promise<void>
    getUpdatedAt(): string | undefined
    save(title: string, expectedUpdatedAt: string): Promise<SaveResult>
    setUpdatedAt(updatedAt: string): void
    pause(reason: "conflict" | "gone", message: string): void
  },
  title: string,
): Promise<RenameResult> {
  let r: SaveResult
  try {
    await deps.flush()
    const expected = deps.getUpdatedAt()
    if (expected === undefined) return { ok: false, message: UNREACHABLE }
    r = await deps.save(title, expected)
  } catch {
    return { ok: false, message: UNREACHABLE }
  }
  if (r.ok) {
    deps.setUpdatedAt(r.updatedAt)
    return { ok: true, title: r.title }
  }
  if (r.kind === "conflict" || r.kind === "gone") deps.pause(r.kind, r.message)
  return { ok: false, message: r.message }
}
