"use server"

import { notesList } from "@un1qu31d/notes-sdk"
import "@/lib/notes-client"
import { messageFor } from "@/lib/api-errors"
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
