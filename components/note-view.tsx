"use client"

import { useRef } from "react"
import { useRouter } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { FolderIcon } from "lucide-react"
import type { Folder, Note } from "@un1qu31d/notes-sdk"
import { settleBeforeLeaving } from "@/components/editor/leave-guard"
import { NoteEditor, type NoteEditorHandle } from "@/components/editor/note-editor"
import { useAutosave } from "@/components/editor/use-autosave"
import { NoteActions } from "@/components/note-actions"
import { NoteConflictBar } from "@/components/note-conflict-bar"
import { NoteTitle } from "@/components/note-title"
import { NoteStatus } from "@/components/note-status"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { resolveWikilink } from "@/app/notes/actions"

/** The open note: its header, then the editor. */
export function NoteView({ note, folders }: { note: Note; folders: Folder[] }) {
  const router = useRouter()
  const folder = folders.find((f) => f.path === note.folder)
  const folderLabel = folder?.parent === null || note.folder === "" ? "Vault root" : note.folder
  const autosave = useAutosave(note)
  const editor = useRef<NoteEditorHandle>(null)

  async function openWikilink(target: string) {
    try {
      const result = await resolveWikilink(target, note.folder)
      if ("error" in result) toast.add({ title: result.error, type: "error" })
      else if (await settleBeforeLeaving()) router.push(result.href)
    } catch {
      toast.add({ title: "Couldn't open that link. Try again.", type: "error" })
    }
  }

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-6 py-6">
      <NoteConflictBar status={autosave.status} note={note} editor={editor} autosave={autosave} />
      <header className="flex flex-col gap-2">
        <div className="flex items-start gap-2">
          <h1 className="min-w-0 flex-1">
            <NoteTitle id={note.id} title={note.title} autosave={autosave} />
          </h1>
          <NoteActions note={note} folders={folders} autosave={autosave} />
        </div>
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
          <NoteStatus status={autosave.status} />
        </div>
      </header>
      <NoteEditor
        key={note.id}
        ref={editor}
        initialContent={autosave.initialContent}
        onChange={autosave.edit}
        onBlur={() => void autosave.flush()}
        onWikilink={openWikilink}
      />
    </article>
  )
}
