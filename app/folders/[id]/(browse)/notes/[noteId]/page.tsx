import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { NoteView } from "@/components/note-view"
import { getFolders } from "@/lib/folders"
import { getNote, noteHref } from "@/lib/notes"

type Props = PageProps<"/folders/[id]/notes/[noteId]">

/** The right column: the open note. */
export default function NotePage({ params }: Props) {
  return (
    <Suspense fallback={<NoteSkeleton />}>
      <OpenNote params={params} />
    </Suspense>
  )
}

async function OpenNote({ params }: Pick<Props, "params">) {
  await connection()
  const { id, noteId } = await params
  const folderId = Number(id)
  const nid = Number(noteId)
  if (!Number.isInteger(folderId) || folderId <= 0 || !Number.isInteger(nid) || nid <= 0) notFound()

  let note, folders
  try {
    ;[note, folders] = await Promise.all([getNote(nid), getFolders()])
  } catch {
    return <p className="p-6 text-sm text-muted-foreground">Couldn&apos;t load this note</p>
  }
  if (!note) notFound()

  // A link from another folder (or an old one, after a move) goes to the note's real folder.
  // If the folder isn't listed at all, noteHref gives "/": show the note here rather than lose it.
  const href = noteHref(folders, note)
  if (href !== "/" && href !== `/folders/${folderId}/notes/${note.id}`) redirect(href)

  return <NoteView note={note} folders={folders} />
}

function NoteSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-6" aria-hidden>
      <Skeleton className="h-7 w-1/2" />
      <Skeleton className="h-4 w-1/3" />
      {["92%", "85%", "70%"].map((width) => (
        <Skeleton key={width} className="h-4" style={{ width }} />
      ))}
    </div>
  )
}
