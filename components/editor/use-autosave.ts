"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { saveNote } from "@/app/notes/actions"
import { createAutosave, type Autosave, type AutosaveStatus } from "@/lib/autosave"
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

/**
 * Autosave for the open note: feed it the editor's `onChange`/`onBlur`. Warns before the tab closes
 * while an edit is unsaved, and lets in-app navigation (`leave-guard`) flush first.
 *
 * Next keeps pages mounted but hidden (Activity) when navigating away, which runs this effect's
 * cleanup: that flushes the pending edit. A save that's failing on the network keeps retrying in the
 * background until it lands or pauses; then the controller is disposed.
 */
export function useAutosave(noteId: number, updatedAt: string) {
  const [store] = useState(createStatusStore)
  const status = useSyncExternalStore(store.subscribe, store.get, () => SAVED)
  const controller = useRef<Autosave | null>(null)

  useEffect(() => {
    let live = true
    const ctl = createAutosave({
      initialUpdatedAt: updatedAt,
      save: (content, expected) => saveNote(noteId, { content }, expected),
      onStatus(s) {
        if (live) store.set(s)
        else if (s.state === "saved" || s.state === "paused") stop()
      },
    })
    const warn = (e: BeforeUnloadEvent) => {
      if (!ctl.dirty) return
      e.preventDefault()
      e.returnValue = "" // older browsers
    }
    function stop() {
      ctl.dispose()
      window.removeEventListener("beforeunload", warn)
    }
    controller.current = ctl
    store.set(SAVED)
    window.addEventListener("beforeunload", warn)
    const unregister = registerPendingSave(ctl)

    return () => {
      live = false
      unregister()
      if (controller.current === ctl) controller.current = null
      void ctl.flush().finally(() => {
        if (!ctl.dirty) stop() // else it's retrying: onStatus stops it once it lands or pauses
      })
    }
    // A new controller per note. `updatedAt` is only the starting expectation: later values come from
    // the controller's own saves, so a refreshed prop mustn't recreate it mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, store])

  return {
    status,
    edit: (content: string) => controller.current?.edit(content),
    flush: () => controller.current?.flush() ?? Promise.resolve(),
  }
}
