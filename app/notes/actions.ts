"use server"

import { notesCreate, notesFindOne, notesList, notesUpdate, type Note } from "@un1qu31d/notes-sdk"
import "@/lib/notes-client"
import { refresh } from "next/cache"
import { isErrorResponse, messageFor, UNEXPECTED, UNREACHABLE } from "@/lib/api-errors"
import { getFolders } from "@/lib/folders"
import { noteHref, pickWikilinkMatch, wikilinkName } from "@/lib/notes"

/** Where a `[[target]]` clicked in a note in `currentFolder` leads, or why it can't be opened. */
export async function resolveWikilink(
  target: string,
  currentFolder: string,
): Promise<{ href: string } | { error: string }> {
  const MAX = 1024
  if (typeof target !== "string" || typeof currentFolder !== "string" || target.length > MAX || currentFolder.length > MAX) {
    return { error: "Invalid link" }
  }
  const name = wikilinkName(target)
  const missing = { error: `No note named “${target}”` }
  if (!name) return missing
  const { data, error, response } = await notesList({ query: { name, limit: 100 } })
  if (error !== undefined || !Array.isArray(data?.items)) return { error: messageFor(error, response) }
  const match = pickWikilinkMatch(data.items, target, currentFolder)
  if (!match) return missing
  try {
    const href = noteHref(await getFolders(), match)
    return href === "/" ? missing : { href }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't open that note." }
  }
}

export type SaveResult =
  | { ok: true; updatedAt: string; title: string; folder: string }
  | {
      ok: false
      kind: "conflict" | "gone" | "exists" | "invalid" | "unreachable" | "server"
      message: string
    }

const INVALID_SAVE: SaveResult = { ok: false, kind: "invalid", message: "Invalid save request" }

/** The single write path for editing a note: autosave, rename and move. */
export async function saveNote(
  id: number,
  patch: { content?: string; title?: string; folder?: string },
  expectedUpdatedAt: string,
): Promise<SaveResult> {
  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    typeof expectedUpdatedAt !== "string" ||
    typeof patch !== "object" ||
    patch === null
  ) {
    return INVALID_SAVE
  }
  const body: { content?: string; title?: string; folder?: string } = {}
  for (const key of ["content", "title", "folder"] as const) {
    const value = patch[key]
    if (value === undefined) continue
    if (typeof value !== "string") return INVALID_SAVE
    body[key] = value
  }
  if (Object.keys(body).length === 0) return INVALID_SAVE

  let result: Awaited<ReturnType<typeof notesUpdate>>
  try {
    result = await notesUpdate({ path: { id }, body: { ...body, expectedUpdatedAt } })
  } catch {
    return { ok: false, kind: "unreachable", message: UNREACHABLE }
  }
  const { data, error, response } = result
  if (!response) return { ok: false, kind: "unreachable", message: UNREACHABLE }

  if (error !== undefined || !response.ok) {
    const message = messageFor(error, response, {
      409: isErrorResponse(error) && error.code === "NOTE_ALREADY_EXISTS" ? "A note with that name already exists here" : undefined,
    })
    const status = response.status
    if (status === 409) {
      const code = isErrorResponse(error) ? error.code : undefined
      if (code === "NOTE_ALREADY_EXISTS") return { ok: false, kind: "exists", message }
      if (code === "CONCURRENT_MODIFICATION") return { ok: false, kind: "conflict", message }
      return { ok: false, kind: "server", message }
    }
    if (status === 404) return { ok: false, kind: "gone", message }
    if (status === 400 || status === 413) return { ok: false, kind: "invalid", message }
    return { ok: false, kind: "server", message }
  }

  if (typeof data?.updatedAt !== "string") return { ok: false, kind: "server", message: UNEXPECTED }
  if (body.title !== undefined || body.folder !== undefined) refresh()
  return { ok: true, updatedAt: data.updatedAt, title: data.title, folder: data.folder }
}

const GONE = "This note was deleted somewhere else."

/** The note as the server holds it now ("Load latest", "Keep mine"). `gone`: it was deleted. */
export async function loadNote(
  id: number,
): Promise<{ ok: true; note: Note } | { ok: false; message: string; gone?: true }> {
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "Invalid note" }
  let result: Awaited<ReturnType<typeof notesFindOne>>
  try {
    result = await notesFindOne({ path: { id } })
  } catch {
    return { ok: false, message: UNREACHABLE }
  }
  const { data, error, response } = result
  if (response?.status === 404) return { ok: false, gone: true, message: GONE }
  if (error !== undefined || !response?.ok) return { ok: false, message: messageFor(error, response) }
  if (typeof data?.id !== "number" || typeof data.content !== "string" || typeof data.updatedAt !== "string") {
    return { ok: false, message: UNEXPECTED }
  }
  return { ok: true, note: data }
}

const TAKEN = "A note with that name already exists here"

/**
 * Creates a note deleted elsewhere again, with the user's text, in `folder` ("Restore here"). If
 * `title` is taken by now, tries `{title} (restored)` once.
 */
export async function restoreNote(
  folder: string,
  title: string,
  content: string,
): Promise<{ ok: true; href: string; id: number; updatedAt: string } | { ok: false; message: string }> {
  const MAX = 1024
  if (
    typeof folder !== "string" ||
    typeof title !== "string" ||
    typeof content !== "string" ||
    folder.length > MAX ||
    title.length > MAX
  ) {
    return { ok: false, message: "Invalid restore request" }
  }

  let created: Note | undefined
  for (const name of [title, `${title} (restored)`]) {
    let result: Awaited<ReturnType<typeof notesCreate>>
    try {
      result = await notesCreate({ body: { folder, title: name, content } })
    } catch {
      return { ok: false, message: UNREACHABLE }
    }
    const { data, error, response } = result
    if (!response) return { ok: false, message: UNREACHABLE }
    if (error === undefined && response.ok) {
      if (typeof data?.id !== "number" || typeof data.updatedAt !== "string") return { ok: false, message: UNEXPECTED }
      created = data
      break
    }
    if (response.status === 409 && isErrorResponse(error) && error.code === "NOTE_ALREADY_EXISTS") continue
    return { ok: false, message: messageFor(error, response) }
  }
  if (!created) return { ok: false, message: TAKEN }

  refresh() // the side menu lists the note again
  const { id, updatedAt } = created
  try {
    return { ok: true, href: noteHref(await getFolders(), created), id, updatedAt }
  } catch {
    return { ok: true, href: "/", id, updatedAt } // created, but its folder can't be found to link to
  }
}
