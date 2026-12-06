import { cache } from "react"
import { foldersListNotes, notesFindOne, type Folder, type Note } from "@un1qu31d/notes-sdk"
import "@/lib/notes-client"
import { messageFor } from "@/lib/api-errors"

const PAGE_SIZE = 50

/** One note, or null when it doesn't exist. Throws on any other failure. */
export const getNote = cache(async (id: number): Promise<Note | null> => {
  const { data, error, response } = await notesFindOne({ path: { id } })
  if (response?.status === 404) return null
  if (error !== undefined || typeof data?.id !== "number") throw new Error(messageFor(error, response))
  return data
})

/** A page of a folder's notes (limit 50); pass `nextCursor` back as `cursor` for the next page. */
export async function getFolderNotes(
  folderId: number,
  cursor?: number,
): Promise<{ items: Note[]; nextCursor: number | null }> {
  const { data, error, response } = await foldersListNotes({
    path: { id: folderId },
    query: { limit: PAGE_SIZE, cursor },
  })
  if (error !== undefined || !Array.isArray(data?.items)) throw new Error(messageFor(error, response))
  return { items: data.items, nextCursor: data.nextCursor ?? null }
}

/** First non-empty body line, frontmatter and Markdown symbols removed. "" if there is none. */
export function notePreview(content: string): string {
  const body = content.replace(/^﻿?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "")
  for (const raw of body.split(/\r?\n/)) {
    const line = raw
      .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)+/, "")
      .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
      .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_~`]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
    if (line) return line
  }
  return ""
}

/** `/folders/{id of the note's folder}/notes/{id}`. Falls back to "/" if the folder isn't listed. */
export function noteHref(folders: Folder[], note: Pick<Note, "id" | "folder">): string {
  const folder = folders.find((f) => f.path === note.folder)
  return folder ? `/folders/${folder.id}/notes/${note.id}` : "/"
}

/** `Folder/Note#Heading` → `{ full: "folder/note", name: "note" }`, lowercased; null if empty. */
function wikilinkParts(target: string): { full: string; name: string } | null {
  const full = target.split("#")[0].trim().toLowerCase()
  if (!full) return null
  return { full, name: full.slice(full.lastIndexOf("/") + 1) }
}

/**
 * The note a `[[target]]` points to. `#subpath` is ignored; `folder/title` matches the note's path.
 * Exact title beats alias, then the current folder, then the lowest id.
 */
export function pickWikilinkMatch(candidates: Note[], target: string, currentFolder: string): Note | undefined {
  const parts = wikilinkParts(target)
  if (!parts) return undefined
  const isPath = parts.full.includes("/")
  const ranked: { note: Note; score: number }[] = []
  for (const note of candidates) {
    let tier: number
    if (isPath) {
      if (note.path.replace(/\.md$/i, "").toLowerCase() !== parts.full) continue
      tier = 0
    } else if (note.title.toLowerCase() === parts.full) tier = 0
    else if (note.aliases.some((a) => a.toLowerCase() === parts.full)) tier = 1
    else continue
    ranked.push({ note, score: tier * 2 + (note.folder === currentFolder ? 0 : 1) })
  }
  ranked.sort((a, b) => a.score - b.score || a.note.id - b.note.id)
  return ranked[0]?.note
}

/** The title part of a wikilink target, for the API's `name` filter. */
export function wikilinkName(target: string): string {
  const base = target.split("#")[0].trim()
  return base.slice(base.lastIndexOf("/") + 1).trim()
}

/** "Untitled", else "Untitled 2", "Untitled 3"… the first not in `taken` (compared ignoring case). */
export function nextUntitledTitle(taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()))
  if (!used.has("untitled")) return "Untitled"
  for (let n = 2; ; n++) if (!used.has(`untitled ${n}`)) return `Untitled ${n}`
}
