"use client"

import { useRouter } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { FolderIcon } from "lucide-react"
import type { Folder, Note } from "@un1qu31d/notes-sdk"
import { NoteEditor } from "@/components/editor/note-editor"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { resolveWikilink } from "@/app/notes/actions"

/** The open note: its header, then the editor. */
export function NoteView({ note, folders }: { note: Note; folders: Folder[] }) {
  const router = useRouter()
  const folder = folders.find((f) => f.path === note.folder)
  const folderLabel = folder?.parent === null || note.folder === "" ? "Vault root" : note.folder

  // Unsaved edits aren't flushed first: autosave arrives later and will flush here.
  async function openWikilink(target: string) {
    try {
      const result = await resolveWikilink(target, note.folder)
      if ("error" in result) toast.add({ title: result.error, type: "error" })
      else router.push(result.href)
    } catch {
      toast.add({ title: "Couldn't open that link. Try again.", type: "error" })
    }
  }

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-6 py-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{note.title}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <FolderIcon className="size-3.5" />
            {folderLabel}
          </span>
          {note.tags.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {note.tags.map((tag) => (
                <Badge key={tag} variant="secondary">
                  #{tag}
                </Badge>
              ))}
            </span>
          )}
          {/* Relative to "now", which differs a little between the server and the browser. */}
          <span suppressHydrationWarning>edited {formatDistanceToNow(new Date(note.updatedAt), { addSuffix: true })}</span>
        </div>
      </header>
      {/* Saving (onChange/onBlur) comes in a later step. */}
      <NoteEditor key={note.id} initialContent={note.content} onChange={noop} onBlur={noop} onWikilink={openWikilink} />
    </article>
  )
}

function noop() {}
