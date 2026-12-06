import type { SaveResult } from "@/app/notes/actions"

export type AutosaveStatus =
  | { state: "saved" }
  | { state: "pending" }
  | { state: "saving" }
  | { state: "retrying"; attempt: number }
  | { state: "paused"; reason: "conflict" | "gone" | "invalid"; message: string }

export type Autosave = {
  /** The editor's full text changed: save it about `delayMs` after the last edit. */
  edit(content: string): void
  /** Save now if anything is unsaved; resolves once that save (and any it was waiting on) settles. */
  flush(): Promise<void>
  /**
   * Leave a conflict pause, expecting `updatedAt` next. Without `content` the unsaved text is saved
   * at once ("Keep mine"); with it, `content` is what the editor now holds and is already saved
   * ("Load latest").
   */
  resume(updatedAt: string, content?: string): void
  /** What the next save will expect the note's `updatedAt` to be. */
  getUpdatedAt(): string
  /**
   * Run another write to the note (a rename) alone: waits for any content save in flight, holds back
   * content saves while `write` runs (edits stay dirty), then on success expects the returned
   * `updatedAt` and lets pending content go out against it. A conflict or deleted note pauses.
   */
  runExclusive(write: (expectedUpdatedAt: string) => Promise<SaveResult>): Promise<SaveResult>
  /** Some edit hasn't been saved yet (true from `edit` until a save of that exact text succeeds). */
  readonly dirty: boolean
  /** Stop all timers; an in-flight save finishes but nothing further is sent. */
  dispose(): void
}

export type NoteSnapshot = { updatedAt: string; content: string }

/**
 * The note text to start editing from: `remembered` (what this tab last saved or typed) unless the
 * page's `note` is strictly newer. Pages shown again from the router cache carry the note as it was
 * first loaded, which is older than this tab's own saves.
 */
export function newerSnapshot<A extends NoteSnapshot, B extends NoteSnapshot>(note: A, remembered: B | undefined): A | B {
  if (!remembered) return note
  const a = Date.parse(note.updatedAt)
  const b = Date.parse(remembered.updatedAt)
  if (Number.isNaN(a) || Number.isNaN(b)) return note
  return b >= a ? remembered : note
}

const UNREACHABLE = "Couldn't reach the server"

/**
 * Saves a note's text as it's edited: debounced, one save in flight at a time, retrying network and
 * server errors with backoff, and pausing on conflicts, deleted notes and content the API rejects.
 * The text sent is exactly the string passed to `edit`.
 */
export function createAutosave(opts: {
  initialUpdatedAt: string
  save(content: string, expectedUpdatedAt: string): Promise<SaveResult>
  onStatus(s: AutosaveStatus): void
  /** A save of `content` succeeded; the note's `updatedAt` is now `updatedAt`. */
  onSaved?(content: string, updatedAt: string): void
  /** An exclusive write succeeded; the note's `updatedAt` is now `updatedAt`. */
  onUpdatedAt?(updatedAt: string): void
  delayMs?: number
  backoffMs?: number[]
}): Autosave {
  const delayMs = opts.delayMs ?? 1000
  const backoff = opts.backoffMs?.length ? opts.backoffMs : [1000, 2000, 5000, 10000]

  let expected = opts.initialUpdatedAt
  /** The editor's latest text, once it has been edited. */
  let latest: string | undefined
  /** The text the server is known to hold, once a save has succeeded. */
  let saved: string | undefined
  /** The save in flight; resolves true if it succeeded. */
  let inFlight: Promise<boolean> | null = null
  /** A save was asked for while one was in flight: send it as soon as that one ends. */
  let again = false
  /** An exclusive write (`runExclusive`) is running: no content save may start. */
  let exclusive: Promise<unknown> | null = null
  let debounce: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  /** Failed attempts in a row (network/server errors). */
  let attempts = 0
  let status: AutosaveStatus = { state: "saved" }
  let disposed = false

  const isDirty = () => latest !== undefined && latest !== saved
  /** Conflict and gone stop saving until `resume`; invalid stops until the next edit. */
  const stopped = () => status.state === "paused"

  function setStatus(next: AutosaveStatus) {
    if (disposed || JSON.stringify(next) === JSON.stringify(status)) return
    status = next
    opts.onStatus(next)
  }

  function clearTimers() {
    clearTimeout(debounce)
    clearTimeout(retry)
    debounce = retry = undefined
  }

  /** Send the latest text now, unless a save is in flight (then send it right after). */
  function request() {
    if (disposed || stopped()) return
    if (!isDirty()) {
      // e.g. undone back to the saved text while waiting to retry
      if (!inFlight) setStatus({ state: "saved" })
      return
    }
    if (inFlight || exclusive) {
      again = true
      return
    }
    void start()
  }

  function start(): Promise<boolean> {
    clearTimers()
    again = false
    const content = latest!
    if (status.state !== "retrying") setStatus({ state: "saving" })
    let result: Promise<SaveResult>
    try {
      result = opts.save(content, expected)
    } catch {
      result = Promise.resolve({ ok: false, kind: "unreachable", message: UNREACHABLE })
    }
    const run = result
      .catch((): SaveResult => ({ ok: false, kind: "unreachable", message: UNREACHABLE }))
      .then((r) => {
        inFlight = null
        finish(content, r)
        return r.ok
      })
    inFlight = run
    return run
  }

  function finish(content: string, r: SaveResult) {
    if (r.ok) {
      expected = r.updatedAt
      saved = content
      attempts = 0
      if (!disposed) opts.onSaved?.(content, r.updatedAt)
      if (!isDirty()) setStatus({ state: "saved" })
      else {
        setStatus({ state: "pending" })
        // Typed during this save: send now if asked for, or if no debounce will (edits made
        // while retrying don't start one).
        if (again || debounce === undefined) request()
      }
      return
    }
    const wanted = again
    again = false
    if (r.kind === "unreachable" || r.kind === "server") {
      attempts += 1
      setStatus({ state: "retrying", attempt: attempts })
      if (disposed) return
      clearTimers()
      retry = setTimeout(() => {
        retry = undefined
        request()
      }, backoff[Math.min(attempts - 1, backoff.length - 1)])
      return
    }
    attempts = 0
    const reason = r.kind === "conflict" || r.kind === "gone" ? r.kind : "invalid"
    if (reason === "invalid" && latest !== content) {
      // Rejected, but newer text (likely the fix) was typed meanwhile: save that instead of showing
      // an error about text that's already gone.
      clearTimeout(retry)
      retry = undefined
      setStatus({ state: "pending" })
      if (wanted || debounce === undefined) request()
      return
    }
    clearTimers()
    setStatus({ state: "paused", reason, message: r.message })
  }

  return {
    edit(content) {
      if (disposed) return
      latest = content
      if (status.state === "paused" && status.reason !== "invalid") return // wait for resume()
      if (status.state === "retrying") return // the retry timer sends the latest text
      if (!isDirty()) {
        clearTimeout(debounce)
        if (!inFlight) setStatus({ state: "saved" })
        return
      }
      setStatus({ state: "pending" })
      clearTimeout(debounce)
      debounce = setTimeout(() => {
        debounce = undefined
        request()
      }, delayMs)
    },

    async flush() {
      clearTimeout(debounce)
      debounce = undefined
      for (;;) {
        if (exclusive) {
          await exclusive
          continue
        }
        if (inFlight) {
          if (!(await inFlight)) return
          continue
        }
        if (disposed || stopped() || !isDirty()) return
        if (!(await start())) return
      }
    },

    resume(updatedAt, content) {
      if (disposed) return
      expected = updatedAt
      attempts = 0
      // Keep mine: the server's text is unknown now (theirs), so the editor's is unsaved even if it
      // matches what this tab saved last.
      if (content !== undefined) latest = saved = content
      else saved = undefined
      status = { state: "pending" } // leave the pause before deciding what to show
      if (isDirty()) {
        if (inFlight) again = true
        else void start()
      } else {
        clearTimers()
        setStatus({ state: "saved" })
      }
    },

    async runExclusive(write) {
      while (inFlight || exclusive) await (inFlight ?? exclusive)
      let r: SaveResult
      const run = (async () => {
        try {
          r = await write(expected)
        } catch {
          r = { ok: false, kind: "unreachable", message: UNREACHABLE }
        }
      })()
      exclusive = run
      await run
      exclusive = null
      if (r!.ok) {
        expected = r!.updatedAt
        if (!disposed) opts.onUpdatedAt?.(r!.updatedAt)
      } else if (r!.kind === "conflict" || r!.kind === "gone") {
        clearTimers()
        setStatus({ state: "paused", reason: r!.kind, message: r!.message })
      }
      // Content typed meanwhile (or a retry that came due) goes out now.
      if (debounce === undefined) request()
      return r!
    },

    getUpdatedAt: () => expected,

    get dirty() {
      return isDirty()
    },

    dispose() {
      clearTimers()
      disposed = true
    },
  }
}
