"use client"

import Link from "next/link"
import { useSelectedLayoutSegments } from "next/navigation"
import { useState, useTransition } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useSaveBeforeNavigate } from "@/components/editor/leave-guard"
import { loadMoreNotes, type NoteListEntry } from "@/app/folders/[id]/(browse)/actions"

/** A row in the note list; highlighted while its note is open in the right column. */
export function NoteListItem({ folderId, note }: { folderId: number; note: NoteListEntry }) {
  // Segments below the (browse) layout: ["notes", "<noteId>"] while a note is open.
  const segments = useSelectedLayoutSegments()
  const active = segments[0] === "notes" && segments[1] === String(note.id)
  const saveFirst = useSaveBeforeNavigate()
  const href = `/folders/${folderId}/notes/${note.id}`

  return (
    <li>
      <Link
        href={href}
        onNavigate={saveFirst(href)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex flex-col gap-0.5 rounded-md px-3 py-2 text-sm outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
          active && "bg-accent text-accent-foreground",
        )}
      >
        <span className="truncate font-medium">{note.title}</span>
        <span className="truncate text-muted-foreground">{note.preview || "No content"}</span>
      </Link>
    </li>
  )
}

/** Rows after the first page, fetched with "Load more" until there is no next cursor. */
export function NoteListMore({ folderId, cursor }: { folderId: number; cursor: number }) {
  const [items, setItems] = useState<NoteListEntry[]>([])
  const [next, setNext] = useState<number | null>(cursor)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function loadMore() {
    if (next === null) return
    startTransition(async () => {
      const result = await loadMoreNotes(folderId, next).catch(() => ({ error: "Couldn't load more notes" }))
      if ("error" in result) {
        setError(result.error)
        return
      }
      setError(undefined)
      setItems((prev) => [...prev, ...result.items])
      setNext(result.nextCursor)
    })
  }

  return (
    <>
      {items.map((note) => (
        <NoteListItem key={note.id} folderId={folderId} note={note} />
      ))}
      {next !== null && (
        <li className="flex flex-col items-center gap-1 px-3 py-2">
          <Button variant="ghost" size="sm" onClick={loadMore} disabled={pending}>
            {pending && <Spinner data-icon="inline-start" />}
            Load more
          </Button>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </li>
      )}
    </>
  )
}
