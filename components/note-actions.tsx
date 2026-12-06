"use client"

import { useId, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { FolderInputIcon, MoreHorizontalIcon, Trash2Icon } from "lucide-react"
import type { Folder } from "@un1qu31d/notes-sdk"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { ParentPicker } from "@/app/folders/parent-picker"
import { deleteNote, saveNote, type SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"
import { parentOptions } from "@/lib/folder-tree"
import { moveNote } from "@/lib/move"
import { isRedirect } from "@/lib/redirect"

type Autosave = {
  runExclusive(write: (expectedUpdatedAt: string) => Promise<SaveResult>): Promise<SaveResult>
  stopSaving(): void
  resumeSaving(): void
}

type NoteActionsProps = {
  note: { id: number; title: string; folder: string }
  folders: Folder[]
  autosave: Autosave
}

/** The ⋯ menu in the note's header: Move to folder, Delete. */
export function NoteActions({ note, folders, autosave }: NoteActionsProps) {
  const [dialog, setDialog] = useState<"move" | "delete" | null>(null)
  const close = (open: boolean) => !open && setDialog(null)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="shrink-0" />}>
          <MoreHorizontalIcon />
          <span className="sr-only">Note actions</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setDialog("move")}>
            <FolderInputIcon />
            Move to folder
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "move" && <MoveDialog note={note} folders={folders} autosave={autosave} onOpenChange={close} />}
      {dialog === "delete" && <DeleteDialog note={note} folders={folders} autosave={autosave} onOpenChange={close} />}
    </>
  )
}

function MoveDialog({
  note,
  folders,
  autosave,
  onOpenChange,
}: NoteActionsProps & { onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const pickerId = useId()
  const [target, setTarget] = useState(note.folder)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function move() {
    setError(undefined)
    startTransition(async () => {
      // Through the autosave's exclusive slot: a content save can't race it, and the autosave's
      // expectation moves with the note.
      const r = await moveNote(
        { runExclusive: autosave.runExclusive, save: (folder, expected) => saveNote(note.id, { folder }, expected) },
        target,
      )
      if (!r.ok) return setError(r.message)
      const folder = folders.find((f) => f.path === r.folder)
      onOpenChange(false)
      // The note's page redirects to its real folder if this list is a little out of date.
      router.push(folder ? `/folders/${folder.id}/notes/${note.id}` : "/")
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !pending && onOpenChange(open)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move to folder</DialogTitle>
          <DialogDescription>Pick the folder for “{note.title}”.</DialogDescription>
        </DialogHeader>
        <ParentPicker
          id={pickerId}
          name="folder"
          parents={parentOptions(folders)}
          value={target}
          onChange={(path) => {
            setTarget(path)
            setError(undefined)
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={pending || target === note.folder} onClick={move}>
            {pending && <Spinner />}
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteDialog({
  note,
  folders,
  autosave,
  onOpenChange,
}: NoteActionsProps & { onOpenChange: (open: boolean) => void }) {
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const folderId = folders.find((f) => f.path === note.folder)?.id

  function remove() {
    if (folderId === undefined) return setError("This note's folder can't be found. Reload and try again.")
    setError(undefined)
    startTransition(async () => {
      // The note is going away: no save may fire against it (a 404 would show "deleted elsewhere").
      autosave.stopSaving()
      // On success the action redirects: the browser navigates, and the call rejects with the redirect.
      const r = await deleteNote(note.id, folderId).catch((e) => (isRedirect(e) ? undefined : { error: UNREACHABLE }))
      if (r?.error) {
        autosave.resumeSaving()
        setError(r.error)
      }
    })
  }

  return (
    <AlertDialog open onOpenChange={(open) => !pending && onOpenChange(open)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{note.title}”?</AlertDialogTitle>
          <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={pending} onClick={remove}>
            {pending && <Spinner />}
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
