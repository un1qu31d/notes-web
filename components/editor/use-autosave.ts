"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { saveNote } from "@/app/notes/actions"
import { createAutosave, newerSnapshot, type Autosave, type AutosaveStatus } from "@/lib/autosave"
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

/** A note's controller, possibly outliving its page while a failed save keeps retrying. */
type Session = {
  ctl: Autosave
  status: AutosaveStatus
  /** Where status goes while the page is showing; null while hidden or unmounted. */
  show: ((s: AutosaveStatus) => void) | null
  stop(): void
}

/**
 * What this tab knows about a note beyond the page's props: the `updatedAt` of its last save here,
 * and the editor's latest text. Pages shown again (Activity, router cache) still carry the note as
 * first loaded, so a new controller and editor start from whichever is newer.
 */
type Memory = {
  /** As of this tab's last save (or the page it started from). */
  updatedAt: string
  /** The text the server holds as of `updatedAt`. */
  saved: string
  /** The editor's latest text, saved or not. */
  content: string
  session?: Session
}
const memory = new Map<number, Memory>()

function startSession(noteId: number, updatedAt: string): Session {
  const warn = (e: BeforeUnloadEvent) => {
    if (!session.ctl.dirty) return
    e.preventDefault()
    e.returnValue = "" // older browsers
  }
  const session: Session = {
    ctl: createAutosave({
      initialUpdatedAt: updatedAt,
      save: (content, expected) => saveNote(noteId, { content }, expected),
      onSaved: (content, savedAt) => {
        const m = memory.get(noteId)
        if (m) {
          m.updatedAt = savedAt
          m.saved = content
        }
      },
      onStatus(s) {
        session.status = s
        if (session.show) session.show(s)
        else if (s.state === "saved" || s.state === "paused") session.stop()
      },
    }),
    status: SAVED,
    show: null,
    stop() {
      session.ctl.dispose()
      window.removeEventListener("beforeunload", warn)
      const m = memory.get(noteId)
      if (m?.session === session) m.session = undefined
    },
  }
  window.addEventListener("beforeunload", warn)
  return session
}

/**
 * Autosave for the open note: feed it the editor's `onChange`/`onBlur`, and start the editor from
 * `initialContent()`. Warns before the tab closes while an edit is unsaved, and lets in-app
 * navigation (`leave-guard`) flush first.
 *
 * Next keeps pages mounted but hidden (Activity) when navigating away, which runs this effect's
 * cleanup: that flushes the pending edit. A save failing on the network keeps retrying in the
 * background until it lands or pauses; if the note is shown again first, the page takes it back.
 */
export function useAutosave(note: { id: number; updatedAt: string; content: string }) {
  const [store] = useState(createStatusStore)
  const status = useSyncExternalStore(store.subscribe, store.get, () => SAVED)
  const session = useRef<Session | null>(null)
  const noteId = note.id

  /** The note as this page should start from (read when the editor mounts). */
  const start = () => newerSnapshot(note, memory.get(noteId))

  useEffect(() => {
    const prev = memory.get(noteId)
    const fromMemory = prev !== undefined && start() === prev
    let mem: Memory
    let s: Session
    if (fromMemory && prev.session) {
      mem = prev
      s = prev.session // still retrying from before: its text is what the editor shows
    } else if (fromMemory) {
      mem = prev
      s = startSession(noteId, mem.updatedAt)
      // Unsaved text left by a controller that stopped (e.g. paused on invalid YAML): pending again.
      if (mem.content !== mem.saved) s.ctl.edit(mem.content)
    } else {
      prev?.session?.stop() // the page's note is newer: that old save would only conflict
      mem = { updatedAt: note.updatedAt, saved: note.content, content: note.content }
      memory.set(noteId, mem)
      s = startSession(noteId, mem.updatedAt)
    }
    mem.session = s
    session.current = s
    s.show = (x) => store.set(x)
    store.set(s.status)
    const unregister = registerPendingSave(s.ctl)

    return () => {
      s.show = null
      unregister()
      if (session.current === s) session.current = null
      void s.ctl.flush().finally(() => {
        if (!s.ctl.dirty) s.stop() // else it's retrying: onStatus stops it once it lands or pauses
      })
    }
    // A session per note. The note's props only seed it: later values come from its own saves, so
    // refreshed props mustn't recreate it mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, store])

  return {
    status,
    initialContent: () => start().content,
    edit(content: string) {
      const s = session.current
      if (!s) return
      const m = memory.get(noteId)
      if (m) m.content = content
      s.ctl.edit(content)
    },
    flush: () => session.current?.ctl.flush() ?? Promise.resolve(),
  }
}
