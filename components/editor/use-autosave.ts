"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { saveNote } from "@/app/notes/actions"
import type { AutosaveStatus } from "@/lib/autosave"
import { createNoteSessions, type Attached, type NoteProps } from "@/lib/note-sessions"
import { registerPendingSave } from "@/components/editor/leave-guard"

const SAVED: AutosaveStatus = { state: "saved" }

/** The status shown for this note, written by whichever controller is live. */
function createStatusStore() {
  let status = SAVED
  const listeners = new Set<() => void>()
  return {
    get: () => status,
    set(next: AutosaveStatus) {
      status = next
      listeners.forEach((l) => l())
    },
    subscribe(l: () => void) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
}

const sessions = createNoteSessions({
  save: (noteId, content, expected) => saveNote(noteId, { content }, expected),
  guardUnload(dirty) {
    const warn = (e: BeforeUnloadEvent) => {
      if (!dirty()) return
      e.preventDefault()
      e.returnValue = "" // older browsers
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  },
})

/**
 * Autosave for the open note: feed it the editor's `onChange`/`onBlur`, and start the editor from
 * `initialContent()`. Warns before the tab closes while an edit is unsaved, and lets in-app
 * navigation (`leave-guard`) flush first.
 *
 * Next keeps pages mounted but hidden (Activity) when navigating away, which runs this effect's
 * cleanup: that flushes the pending edit. A save failing on the network keeps retrying in the
 * background until it lands or pauses; if the note is shown again first, the page takes it back.
 */
export function useAutosave(note: NoteProps) {
  const [store] = useState(createStatusStore)
  const status = useSyncExternalStore(store.subscribe, store.get, () => SAVED)
  const page = useRef<Attached | null>(null)

  useEffect(() => {
    const attached = sessions.attach(note, (s) => store.set(s))
    page.current = attached
    const unregister = registerPendingSave(attached.ctl)
    return () => {
      unregister()
      if (page.current === attached) page.current = null
      attached.detach()
    }
    // A session per note. The note's props only seed it: later values come from its own saves, so
    // refreshed props mustn't recreate it mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id, store])

  return {
    status,
    /** The text to start the editor from (read when the editor is created). */
    initialContent: () => sessions.initial(note).content,
    edit: (content: string) => page.current?.edit(content),
    flush: () => page.current?.flush() ?? Promise.resolve(),
    /** The `updatedAt` the next save expects. */
    getUpdatedAt: () => page.current?.ctl.getUpdatedAt(),
    /** A rename succeeded: keep the controller and this tab's memory of the note in step. */
    setUpdatedAt: (updatedAt: string) => page.current?.setUpdatedAt(updatedAt),
    /** A rename hit a conflict or a deleted note: show the conflict bar. */
    pause: (reason: "conflict" | "gone", message: string) => page.current?.ctl.pause(reason, message),
    /** After "Load latest" (pass the loaded content) or "Keep mine" (don't). */
    resume: (updatedAt: string, content?: string) => page.current?.resume(updatedAt, content),
  }
}
