import type { SaveResult } from "@/app/notes/actions"
import { createAutosave, newerSnapshot, type Autosave, type AutosaveStatus } from "@/lib/autosave"

const SAVED: AutosaveStatus = { state: "saved" }

export type NoteProps = { id: number; updatedAt: string; content: string }

/** A note's autosave controller, which can outlive its page while a failed save keeps retrying. */
type Session = {
  ctl: Autosave
  status: AutosaveStatus
  /** Where status goes while a page shows the note; null while hidden or unmounted. */
  show: ((s: AutosaveStatus) => void) | null
  stopped: boolean
  stop(): void
}

/**
 * What this tab knows about a note beyond a page's props. Pages shown again (Activity, router cache)
 * still carry the note as first loaded, so a new controller and editor start from whichever is newer.
 */
type Memory = {
  /** As of this tab's last save, resume, or the page it started from. */
  updatedAt: string
  /** The text the server holds as of `updatedAt`; undefined once unknown (after "Keep mine"). */
  saved: string | undefined
  /** The editor's latest text, saved or not. */
  content: string
  session?: Session
}

/** The open page's handle on its note's session. */
export type Attached = {
  readonly ctl: Autosave
  edit(content: string): void
  flush(): Promise<void>
  /** After "Load latest" (with the loaded `content`) or "Keep mine" (without). */
  resume(updatedAt: string, content?: string): void
  /** The page is hidden or unmounted: save what's pending, then let the session go. */
  detach(): void
}

/**
 * Autosave sessions for the notes opened in this tab. No React and no DOM: `useAutosave` attaches a
 * page in an effect and detaches it in the cleanup, which may run (and re-attach) at any time.
 */
export function createNoteSessions(deps: {
  save(noteId: number, content: string, expectedUpdatedAt: string): Promise<SaveResult>
  /**
   * Warn before the tab closes while `dirty()`, and call `flush()` when the page is hidden (mobile
   * browsers may discard it without `beforeunload`); returns the function that removes both.
   */
  guardUnload(dirty: () => boolean, flush: () => Promise<void>): () => void
  delayMs?: number
  backoffMs?: number[]
}) {
  const memory = new Map<number, Memory>()

  function startSession(noteId: number, updatedAt: string): Session {
    const session: Session = {
      ctl: createAutosave({
        initialUpdatedAt: updatedAt,
        save: (content, expected) => deps.save(noteId, content, expected),
        onSaved(content, savedAt) {
          const m = memory.get(noteId)
          if (m?.session === session) {
            m.updatedAt = savedAt
            m.saved = content
          }
        },
        onUpdatedAt(updatedAt) {
          const m = memory.get(noteId)
          if (m?.session === session) m.updatedAt = updatedAt
        },
        onStatus(s) {
          session.status = s
          if (session.show) session.show(s)
          else if (s.state === "saved" || s.state === "paused") session.stop()
        },
        delayMs: deps.delayMs,
        backoffMs: deps.backoffMs,
      }),
      status: SAVED,
      show: null,
      stopped: false,
      stop() {
        if (session.stopped) return
        session.stopped = true
        session.ctl.dispose()
        unguard()
        const m = memory.get(noteId)
        if (m?.session === session) m.session = undefined
      },
    }
    const unguard = deps.guardUnload(
      () => session.ctl.dirty,
      () => session.ctl.flush(),
    )
    return session
  }

  /**
   * Whether a page showing `note` starts from this tab's memory: when it is at least as new, or when
   * it holds unsaved text (the user's writing is never dropped for a newer server copy: it stays
   * pending against the old `updatedAt`, so its save conflicts and the user chooses) unless the newer
   * copy already holds exactly that text.
   */
  function startsFromMemory(note: NoteProps, m: Memory | undefined): boolean {
    if (!m) return false
    if (newerSnapshot(note, m) === m) return true
    return m.content !== m.saved && m.content !== note.content
  }

  return {
    /** The note a page should start its editor from. */
    initial(note: NoteProps): { updatedAt: string; content: string } {
      const m = memory.get(note.id)
      return m && startsFromMemory(note, m) ? m : note
    },

    /**
     * Stop saving the note (it is being deleted: nothing may save against it, or a 404 would show
     * "deleted elsewhere"). The memory stays, so a page can attach again if the delete fails.
     */
    stopSaving(noteId: number) {
      memory.get(noteId)?.session?.stop()
    },

    /** Show `note` in a page: reuse or start its session, and send its status to `show`. */
    attach(note: NoteProps, show: (s: AutosaveStatus) => void): Attached {
      const noteId = note.id
      const prev = memory.get(noteId)
      const fromMemory = startsFromMemory(note, prev)
      let mem: Memory
      let s: Session
      if (fromMemory && prev?.session && !prev.session.stopped) {
        mem = prev
        s = prev.session // still saving from before: its text is what the editor shows
      } else if (fromMemory && prev) {
        mem = prev
        s = startSession(noteId, mem.updatedAt)
        // Unsaved text left by a controller that stopped (e.g. paused on invalid YAML): pending again.
        if (mem.content !== mem.saved) s.ctl.edit(mem.content)
      } else {
        prev?.session?.stop() // the page's note is newer and holds all this tab's text
        mem = { updatedAt: note.updatedAt, saved: note.content, content: note.content }
        memory.set(noteId, mem)
        s = startSession(noteId, mem.updatedAt)
      }
      mem.session = s
      s.show = show
      show(s.status)

      let attached = true
      return {
        ctl: s.ctl,
        edit(content) {
          if (!attached) return
          mem.content = content
          s.ctl.edit(content)
        },
        flush: () => s.ctl.flush(),
        resume(updatedAt, content) {
          mem.updatedAt = updatedAt
          // Keep mine: the server holds their text until the user's lands, so it's unsaved even if
          // it matches what this tab saved last.
          if (content !== undefined) mem.saved = mem.content = content
          else mem.saved = undefined
          s.ctl.resume(updatedAt, content)
        },
        detach() {
          if (!attached) return
          attached = false
          if (s.show === show) s.show = null
          void s.ctl.flush().finally(() => {
            // Only if no page took the session back meanwhile (StrictMode remount, quick Back);
            // if it's still unsaved, it's retrying and `onStatus` stops it once it lands or pauses.
            if (s.show === null && !s.ctl.dirty) s.stop()
          })
        },
      }
    },
  }
}
