"use server"

import { getFolderNotes, notePreview } from "@/lib/notes"

export type NoteListEntry = { id: number; title: string; preview: string }

export type LoadMoreResult = { items: NoteListEntry[]; nextCursor: number | null } | { error: string }

/** The next page of a folder's notes for "Load more". Sends previews, not full note bodies. */
export async function loadMoreNotes(folderId: number, cursor: number): Promise<LoadMoreResult> {
  if (!Number.isInteger(folderId) || folderId <= 0 || !Number.isInteger(cursor)) {
    return { error: "Couldn't load more notes" }
  }
  try {
    const page = await getFolderNotes(folderId, cursor)
    return {
      items: page.items.map((note) => ({ id: note.id, title: note.title, preview: notePreview(note.content) })),
      nextCursor: page.nextCursor,
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't load more notes" }
  }
}
