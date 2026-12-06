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
 * "Load latest": copy the user's text, load the server's, show it in the editor and resume saving
 * from it. `copied` is false if any copy of the text was only shown in the dialog.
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

/** "Restore here": create the note again with the user's text, then open it. */
export async function restoreHere(deps: {
  text(): string
  restore(content: string): Promise<{ ok: true; href: string } | { ok: false; message: string }>
  /** The text is safe in the new note: stop treating it as unsaved in the deleted one. */
  forget(content: string): void
  navigate(href: string): void
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const text = deps.text()
  const r = await deps.restore(text)
  if (!r.ok) return r
  deps.forget(text)
  deps.navigate(r.href)
  return { ok: true }
}
