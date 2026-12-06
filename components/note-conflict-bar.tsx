"use client"

import { useState, type RefObject } from "react"
import { useRouter } from "next/navigation"
import { CircleAlertIcon } from "lucide-react"
import type { NoteEditorHandle } from "@/components/editor/note-editor"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { loadNote, restoreNote, saveNote } from "@/app/notes/actions"
import type { AutosaveStatus } from "@/lib/autosave"
import { conflictKind, keepMine, loadLatest, restoreHere } from "@/lib/conflict"

type Props = {
  status: AutosaveStatus
  note: { id: number; folder: string; title: string }
  editor: RefObject<NoteEditorHandle | null>
  /** `useAutosave`'s handle: always resume through it, so the tab's memory of the note follows. */
  autosave: { resume(updatedAt: string, content?: string): void; flush(): Promise<void> }
}

const NOT_READY = "The editor isn't ready yet. Try again."

/**
 * Above the note while autosave is paused because the note changed or was deleted somewhere else:
 * "Load latest" / "Keep mine", or "Restore here". A failed action leaves everything as it was and
 * shows why in the bar.
 */
export function NoteConflictBar({ status, note, editor, autosave }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  // Both only apply to the pause they were found in: a new status starts clean.
  const [error, setError] = useState<{ for: AutosaveStatus; message: string } | null>(null)
  const [goneFor, setGoneFor] = useState<AutosaveStatus | null>(null)
  const [shown, setShown] = useState<{ text: string; closed(): void } | null>(null)

  const kind = goneFor === status ? "gone" : conflictKind(status)
  if (!kind) return null
  const message = error?.for === status ? error.message : null

  async function run(action: (text: () => string) => Promise<{ ok: true } | { ok: false; message: string; gone?: true }>) {
    const handle = editor.current
    if (!handle || handle.getContent() === undefined) {
      setError({ for: status, message: NOT_READY })
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await action(() => handle.getContent() ?? "")
      if (r.ok) return
      if (r.gone) setGoneFor(status) // deleted since: offer Restore here instead
      else setError({ for: status, message: r.message })
    } catch {
      setError({ for: status, message: "Something went wrong. Try again." })
    } finally {
      setBusy(false)
    }
  }

  const onLoadLatest = () =>
    run(async (text) => {
      const r = await loadLatest({
        text,
        copy: async (t) => {
          if (!navigator.clipboard) throw new Error("No clipboard")
          await navigator.clipboard.writeText(t)
        },
        showText: (t) => new Promise<void>((closed) => setShown({ text: t, closed })),
        load: () => loadNote(note.id),
        replace: (content) => editor.current?.replaceContent(content),
        resume: (updatedAt, content) => autosave.resume(updatedAt, content),
        refresh: () => router.refresh(),
      })
      if (r.ok && r.copied) toast.add({ title: "Your version was copied to the clipboard", type: "success" })
      return r
    })

  const onKeepMine = () =>
    run(() =>
      keepMine({
        load: () => loadNote(note.id),
        resume: (updatedAt) => autosave.resume(updatedAt),
        flush: () => autosave.flush(),
      }),
    )

  const onRestore = () =>
    run((text) =>
      restoreHere({
        text,
        restore: (content) => restoreNote(note.folder, note.title, content),
        save: (id, content, expected) => saveNote(id, { content }, expected),
        // The deleted note's session would otherwise keep warning about unsaved text.
        forget: (content) => autosave.resume(new Date(0).toISOString(), content),
        navigate: (href) => router.replace(href),
      }),
    )

  return (
    <>
      <Alert variant="destructive" data-conflict={kind}>
        <CircleAlertIcon />
        <AlertTitle>
          {kind === "conflict" ? "This note changed somewhere else." : "This note was deleted somewhere else."}
        </AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2 pt-1">
            {kind === "conflict" ? (
              <>
                <Button size="sm" disabled={busy} onClick={onLoadLatest}>
                  Load latest
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={onKeepMine}>
                  Keep mine
                </Button>
              </>
            ) : (
              <Button size="sm" disabled={busy} onClick={onRestore}>
                Restore here
              </Button>
            )}
          </div>
          {message && <p>{message}</p>}
        </AlertDescription>
      </Alert>
      <Dialog
        open={shown !== null}
        onOpenChange={(open) => {
          if (open || !shown) return
          shown.closed()
          setShown(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Your version</DialogTitle>
            <DialogDescription>
              Copying to the clipboard isn&apos;t allowed here. Copy your text below before loading the latest version.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            readOnly
            value={shown?.text ?? ""}
            aria-label="Your version"
            className="max-h-80 min-h-40 font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
    </>
  )
}
