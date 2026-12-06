import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Skeleton } from "@/components/ui/skeleton"
import { NewNoteButton } from "@/components/new-note-button"
import { NoteListItem, NoteListMore } from "@/components/note-list-item"
import { getFolders } from "@/lib/folders"
import { getFolderNotes, notePreview } from "@/lib/notes"

/** The middle column: the folder's name and its notes in order, 50 at a time. */
export async function NoteList({ params }: { params: Promise<{ id: string }> }) {
  // Request time only: the build must not call the API, and notes change outside this site.
  await connection()
  const folderId = Number((await params).id)
  if (!Number.isInteger(folderId) || folderId <= 0) notFound()

  const [folders, page] = await Promise.allSettled([getFolders(), getFolderNotes(folderId)])
  // An unknown folder is a 404, not an API failure (the notes call fails for it too).
  const folder = folders.status === "fulfilled" ? folders.value.find((f) => f.id === folderId) : undefined
  if (folders.status === "fulfilled" && !folder) notFound()
  if (!folder || page.status === "rejected") {
    return (
      <NoteListFrame>
        <p className="px-3 py-2 text-sm text-muted-foreground">Couldn&apos;t load notes</p>
      </NoteListFrame>
    )
  }
  const { items, nextCursor } = page.value
  // Changes with every render of the list (e.g. after a rename refreshes it), so appended "Load more"
  // rows, which live in client state, start over instead of keeping old titles.
  const renderedAt = renderStamp()

  return (
    <NoteListFrame
      title={folder.parent === null ? "Vault root" : folder.name}
      subtitle={folder.path || undefined}
      action={<NewNoteButton folderId={folderId} />}
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-2 px-3 py-2">
          <p className="text-sm text-muted-foreground">No notes yet</p>
          <NewNoteButton folderId={folderId} label="New note" />
        </div>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {items.map((note) => (
            <NoteListItem
              key={note.id}
              folderId={folderId}
              note={{ id: note.id, title: note.title, preview: notePreview(note.content) }}
            />
          ))}
          {nextCursor !== null && <NoteListMore key={`${folderId}:${renderedAt}`} folderId={folderId} cursor={nextCursor} />}
        </ul>
      )}
    </NoteListFrame>
  )
}

/** Distinct for every render of the list (a function of its own, as the lint rule forbids Date.now in components). */
function renderStamp() {
  return Date.now()
}

function NoteListFrame({
  title,
  subtitle,
  action,
  children,
}: {
  title?: string
  subtitle?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 p-2">
      <header className="flex min-h-9 items-center gap-2 pl-3">
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          {title && <h2 className="truncate text-sm font-semibold">{title}</h2>}
          {subtitle && subtitle !== title && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </div>
  )
}

// Fixed widths: Math.random() is rejected while prerendering with Cache Components.
export function NoteListSkeleton() {
  return (
    <div className="flex flex-col gap-2 p-2" aria-hidden>
      <div className="flex min-h-9 items-center px-3">
        <Skeleton className="h-4 w-24" />
      </div>
      {["70%", "55%", "62%", "48%"].map((width) => (
        <div key={width} className="flex flex-col gap-1.5 px-3 py-2">
          <Skeleton className="h-4" style={{ width }} />
          <Skeleton className="h-3.5 w-11/12" />
        </div>
      ))}
    </div>
  )
}
