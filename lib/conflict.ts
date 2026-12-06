import type { Note } from "@un1qu31d/notes-sdk"
import type { AutosaveStatus } from "@/lib/autosave"

/**
 * The note-changed-elsewhere bar's three actions, without React or the DOM. The owner's text is
 * never lost: "Load latest" puts it on the clipboard (or in a dialog) before replacing it, and every
 * action leaves things as they were if the server can't be reached.
 */

export type ConflictKind = "conflict" | "gone"

type LoadResult = { ok: true; note: Note } | { ok: false; message: string; gone?: true }
type Failure = { ok: false; message: string; gone?: true }

/** Which bar the autosave status calls for: invalid content keeps its message in the status marker. */
export function conflictKind(status: AutosaveStatus): ConflictKind | null {
  if (status.state !== "paused" || status.reason === "invalid") return null
  return status.reason
}

/**
 * "Load latest": copy the user's text, load the server's, show it in the editor, resume saving
 * from it and refresh the page around it. `copied` is false if any copy of the text was only shown in the dialog.
 */
export async function loadLatest(deps: {
  /** The editor's text now. */
  text(): string
  /** Put `text` on the clipboard; rejects if that's denied. */
  copy(text: string): Promise<void>
  /** Show `text` read-only to copy by hand; resolves once closed. */
  showText(text: string): Promise<void>
  load(): Promise<LoadResult>
  replace(content: string): void
  resume(updatedAt: string, content: string): void
  /** Re-render the page so its header (title, tags, "edited") shows the loaded note. */
  refresh(): void
}): Promise<{ ok: true; copied: boolean } | Failure> {
  let copied = true
  const keep = async (text: string) => {
    try {
      await deps.copy(text)
    } catch {
      copied = false
      await deps.showText(text)
    }
  }

  let kept = deps.text()
  await keep(kept)
  const r = await deps.load()
  if (!r.ok) return r
  // Typed more while that was loading or the dialog was open: keep that too before replacing it.
  for (let now = deps.text(); now !== kept; now = deps.text()) {
    kept = now
    await keep(kept)
  }
  deps.replace(r.note.content)
  deps.resume(r.note.updatedAt, r.note.content)
  deps.refresh()
  return { ok: true, copied }
}

/** "Keep mine": save the user's text over the other change, against the latest `updatedAt`. */
export async function keepMine(deps: {
  load(): Promise<LoadResult>
  resume(updatedAt: string): void
  flush(): Promise<void>
}): Promise<{ ok: true } | Failure> {
  const r = await deps.load()
  if (!r.ok) return r
  deps.resume(r.note.updatedAt)
  await deps.flush()
  return { ok: true }
}

/**
 * "Restore here": create the note again with the user's text, then open it. Text typed while that
 * request was out is saved to the new note first, so what `forget` records is always the editor's
 * latest text, never an older capture. If that save fails, stay here with the old note still unsaved.
 */
export async function restoreHere(deps: {
  text(): string
  restore(
    content: string,
  ): Promise<{ ok: true; href: string; id: number; updatedAt: string } | { ok: false; message: string }>
  /** Save `content` to the restored note (autosave's `saveNote`). */
  save(id: number, content: string, expectedUpdatedAt: string): Promise<{ ok: true; updatedAt: string } | { ok: false; message: string }>
  /** The text is safe in the new note: stop treating it as unsaved in the deleted one. */
  forget(content: string): void
  navigate(href: string): void
}): Promise<{ ok: true } | { ok: false; message: string }> {
  let saved = deps.text()
  const r = await deps.restore(saved)
  if (!r.ok) return r
  let updatedAt = r.updatedAt
  for (let now = deps.text(); now !== saved; now = deps.text()) {
    const s = await deps.save(r.id, now, updatedAt)
    if (!s.ok) return { ok: false, message: `Restored, but your latest changes weren't saved to it: ${s.message}` }
    saved = now
    updatedAt = s.updatedAt
  }
  deps.forget(saved)
  deps.navigate(r.href)
  return { ok: true }
}
