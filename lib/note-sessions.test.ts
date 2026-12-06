import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SaveResult } from "@/app/notes/actions"
import type { AutosaveStatus } from "@/lib/autosave"
import { createNoteSessions } from "@/lib/note-sessions"

type Call = { noteId: number; content: string; expected: string; resolve(r: SaveResult): void }

function setup() {
  const calls: Call[] = []
  const save = vi.fn(
    (noteId: number, content: string, expected: string) =>
      new Promise<SaveResult>((resolve) => calls.push({ noteId, content, expected, resolve })),
  )
  const guards = new Set<() => boolean>()
  const flushes = new Set<() => Promise<void>>()
  const sessions = createNoteSessions({
    save,
    guardUnload(dirty, flush) {
      guards.add(dirty)
      flushes.add(flush)
      return () => {
        guards.delete(dirty)
        flushes.delete(flush)
      }
    },
    backoffMs: [100],
  })
  /** Would closing the tab warn now? */
  const warns = () => [...guards].some((d) => d())
  /** The page goes hidden (tab switch, iOS closing it): what `useAutosave` does on visibilitychange. */
  const hide = () => [...flushes].forEach((f) => void f())
  return { sessions, save, calls, guards, warns, hide }
}

const T0 = "2026-12-06T10:00:00.000Z"
const T1 = "2026-12-06T10:00:01.000Z"
const T2 = "2026-12-06T10:00:02.000Z"
const T5 = "2026-12-06T10:00:05.000Z"
const note = { id: 7, updatedAt: T0, content: "start" }
const ok = (updatedAt: string): SaveResult => ({ ok: true, updatedAt, title: "T", folder: "" })
const settle = () => vi.advanceTimersByTimeAsync(0)
const statuses = () => {
  const list: AutosaveStatus[] = []
  return { list, show: (s: AutosaveStatus) => list.push(s), last: () => list[list.length - 1] }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe("createNoteSessions", () => {
  it("stopSaving stops the note's session: no save fires, no warning", async () => {
    const { sessions, save, warns } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("start a")
    sessions.stopSaving(note.id)
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).not.toHaveBeenCalled()
    expect(warns()).toBe(false)
  })

  it("a page attached again after stopSaving saves its unsaved text", async () => {
    const { sessions, save, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("start a")
    sessions.stopSaving(note.id)
    page.detach()
    sessions.attach(note, statuses().show)
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(calls[0]).toMatchObject({ content: "start a", expected: T0 })
  })

  it("keeps saving after cleanup → remount → the cleanup's flush settles (StrictMode)", async () => {
    const { sessions, save, calls, warns } = setup()
    const first = sessions.attach(note, statuses().show)
    first.edit("start a")
    first.detach() // cleanup: flush sends "start a"
    const second = sessions.attach(note, statuses().show) // remount before that save returns
    calls[0].resolve(ok(T1))
    await settle() // the cleanup's flush settles with nothing unsaved
    second.edit("start ab")
    expect(warns()).toBe(true) // the session wasn't disposed under the page
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]).toMatchObject({ content: "start ab", expected: T1 })
  })

  it("keeps saving after a StrictMode remount with nothing pending", async () => {
    const { sessions, save } = setup()
    sessions.attach(note, statuses().show).detach()
    const page = sessions.attach(note, statuses().show)
    await settle()
    page.edit("start!")
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledWith(7, "start!", T0)
  })

  it("stops a session once its page is gone and its last save landed", async () => {
    const { sessions, calls, guards } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("x")
    page.detach()
    expect(guards.size).toBe(1)
    calls[0].resolve(ok(T1))
    await settle()
    expect(guards.size).toBe(0)
  })

  it("starts a page shown again with stale props from this tab's last save", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("start a")
    page.detach()
    calls[0].resolve(ok(T1))
    await settle()
    // Back: the router cache still has the note as first loaded.
    expect(sessions.initial(note)).toEqual(expect.objectContaining({ updatedAt: T1, content: "start a" }))
    const again = sessions.attach(note, statuses().show)
    again.edit("start ab")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "start ab", expected: T1 })
  })

  it("takes back a session still saving when its page returns (Back before the leave-save lands)", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("start a")
    page.detach()
    const st = statuses()
    const again = sessions.attach(note, st.show)
    expect(again.ctl).toBe(page.ctl)
    expect(sessions.initial(note).content).toBe("start a")
    calls[0].resolve(ok(T1))
    await settle()
    expect(st.last()).toEqual({ state: "saved" })
    again.edit("start ab")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "start ab", expected: T1 })
  })

  it("takes back a session retrying in the background, showing its status", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("offline")
    page.detach()
    calls[0].resolve({ ok: false, kind: "unreachable", message: "down" })
    await settle()
    const st = statuses()
    const again = sessions.attach(note, st.show)
    expect(again.ctl).toBe(page.ctl)
    expect(st.last()).toEqual({ state: "retrying", attempt: 1 })
    expect(sessions.initial(note).content).toBe("offline")
    await vi.advanceTimersByTimeAsync(100)
    calls[1].resolve(ok(T1))
    await settle()
    expect(st.last()).toEqual({ state: "saved" })
  })

  it("starts from the page's props when they're newer and nothing is unsaved", async () => {
    const { sessions, calls, guards } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("mine")
    page.detach()
    calls[0].resolve(ok(T1))
    await settle()
    const fresh = { id: 7, updatedAt: T5, content: "changed elsewhere" }
    expect(sessions.initial(fresh)).toBe(fresh)
    const again = sessions.attach(fresh, statuses().show)
    expect(again.ctl).not.toBe(page.ctl)
    expect(guards.size).toBe(1)
    again.edit("changed elsewhere!")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[calls.length - 1]).toMatchObject({ content: "changed elsewhere!", expected: T5 })
  })

  it("keeps a session retrying unsaved text when the page returns with newer props", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("mine")
    page.detach()
    calls[0].resolve({ ok: false, kind: "unreachable", message: "down" })
    await settle()
    const fresh = { id: 7, updatedAt: T5, content: "changed elsewhere" }
    expect(sessions.initial(fresh)).toEqual(expect.objectContaining({ updatedAt: T0, content: "mine" }))
    const st = statuses()
    const again = sessions.attach(fresh, st.show)
    expect(again.ctl).toBe(page.ctl)
    await vi.advanceTimersByTimeAsync(100)
    expect(calls[1]).toMatchObject({ content: "mine", expected: T0 })
    calls[1].resolve({ ok: false, kind: "conflict", message: "Changed elsewhere" })
    await settle()
    expect(st.last()).toMatchObject({ state: "paused", reason: "conflict" })
  })

  it("keeps unsaved text after a conflict when the note returns with newer props, still in conflict", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("MY TEXT")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve({ ok: false, kind: "conflict", message: "Changed elsewhere" })
    await settle() // the conflict bar shows
    page.detach() // leave the note without choosing
    await settle()
    const fresh = { id: 7, updatedAt: T5, content: "changed elsewhere" }
    expect(sessions.initial(fresh)).toEqual(expect.objectContaining({ updatedAt: T0, content: "MY TEXT" }))
    const st = statuses()
    const again = sessions.attach(fresh, st.show)
    expect(st.last()).toMatchObject({ state: "paused", reason: "conflict" }) // the bar is back
    expect(again.ctl.dirty).toBe(true)
    again.resume(T5) // Keep mine
    expect(calls[1]).toMatchObject({ content: "MY TEXT", expected: T5 })
  })

  it("keeps unsaved text from a stopped session when the note returns with newer props; its save conflicts", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("---\na: [\n---\nMY TEXT")
    page.detach()
    calls[0].resolve({ ok: false, kind: "invalid", message: "Invalid frontmatter" })
    await settle() // paused while hidden: the session stops
    const fresh = { id: 7, updatedAt: T5, content: "changed elsewhere" }
    expect(sessions.initial(fresh)).toEqual(expect.objectContaining({ updatedAt: T0, content: "---\na: [\n---\nMY TEXT" }))
    const st = statuses()
    sessions.attach(fresh, st.show)
    expect(st.last()).toEqual({ state: "pending" })
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "---\na: [\n---\nMY TEXT", expected: T0 })
    calls[1].resolve({ ok: false, kind: "conflict", message: "Changed elsewhere" })
    await settle()
    expect(st.last()).toMatchObject({ state: "paused", reason: "conflict" })
    expect(sessions.initial(fresh).content).toBe("---\na: [\n---\nMY TEXT")
  })

  it("adopts newer props without a conflict when they already hold the unsaved text", async () => {
    const { sessions, calls, save } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("same")
    page.detach()
    calls[0].resolve({ ok: false, kind: "invalid", message: "Rejected" })
    await settle()
    const fresh = { id: 7, updatedAt: T5, content: "same" }
    expect(sessions.initial(fresh)).toBe(fresh)
    const st = statuses()
    sessions.attach(fresh, st.show)
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(st.last()).toEqual({ state: "saved" })
  })

  it("makes unsaved text from a stopped session pending again when the note returns", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("---\na: [\n---\n")
    page.detach()
    calls[0].resolve({ ok: false, kind: "invalid", message: "Invalid frontmatter" })
    await settle() // paused while hidden: the session stops
    const st = statuses()
    sessions.attach(note, st.show)
    expect(sessions.initial(note).content).toBe("---\na: [\n---\n")
    expect(st.last()).toEqual({ state: "pending" })
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "---\na: [\n---\n", expected: T0 })
  })

  it("resume() with content (Load latest) updates what a returning page starts from", async () => {
    const { sessions, calls, save } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("mine")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve({ ok: false, kind: "conflict", message: "Changed elsewhere" })
    await settle()
    page.resume(T5, "theirs") // the editor now shows "theirs"
    expect(page.ctl.dirty).toBe(false)
    page.detach()
    await settle()
    expect(sessions.initial(note)).toEqual(expect.objectContaining({ updatedAt: T5, content: "theirs" }))
    const again = sessions.attach(note, statuses().show)
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1) // "mine" isn't sent again
    again.edit("theirs+")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "theirs+", expected: T5 })
  })

  it("resume() without content (Keep mine) saves against the new updatedAt and remembers it", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("mine")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve({ ok: false, kind: "conflict", message: "Changed elsewhere" })
    await settle()
    page.resume(T2)
    expect(calls[1]).toMatchObject({ content: "mine", expected: T2 })
    expect(sessions.initial(note)).toEqual(expect.objectContaining({ updatedAt: T2, content: "mine" }))
    calls[1].resolve(ok(T5))
    await settle()
    expect(sessions.initial(note)).toEqual(expect.objectContaining({ updatedAt: T5, content: "mine" }))
  })

  it("resume() without content (Keep mine) re-queues the text on return even if it matches the last save", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("mine")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(ok(T1)) // the server held "mine"…
    await settle()
    page.edit("mine2")
    await vi.advanceTimersByTimeAsync(1000)
    calls[1].resolve({ ok: false, kind: "conflict", message: "Changed elsewhere" }) // …then theirs
    await settle()
    page.edit("mine") // undone back to the text this tab last saved
    page.resume(T2) // Keep mine
    expect(calls[2]).toMatchObject({ content: "mine", expected: T2 })
    calls[2].resolve({ ok: false, kind: "unreachable", message: "offline" })
    await settle()
    page.detach() // leaving flushes it again…
    expect(calls[3]).toMatchObject({ content: "mine", expected: T2 })
    calls[3].resolve({ ok: false, kind: "invalid", message: "Rejected" }) // …and the hidden session stops
    await settle()
    const again = sessions.attach(note, statuses().show) // the page comes back with older props
    expect(sessions.initial(note).content).toBe("mine")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[4]).toMatchObject({ content: "mine", expected: T2 }) // still unsaved: sent again
    again.detach()
  })

  it("saves pending text at once when the page is hidden, without waiting for the debounce", async () => {
    const { sessions, calls, hide } = setup()
    const page = sessions.attach(note, statuses().show)
    page.edit("start a")
    hide()
    expect(calls[0]).toMatchObject({ content: "start a", expected: T0 })
  })

  it("ignores edits from a page after it detached", async () => {
    const { sessions, save } = setup()
    const page = sessions.attach(note, statuses().show)
    page.detach()
    page.edit("late")
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).not.toHaveBeenCalled()
    expect(sessions.initial(note).content).toBe("start")
  })
})

describe("createNoteSessions runExclusive", () => {
  const rename = (page: { ctl: { runExclusive(w: (e: string) => Promise<SaveResult>): Promise<SaveResult> } }, to: string) =>
    page.ctl.runExclusive(async () => ok(to))

  it("advances the controller and the memory a returning page starts from", async () => {
    const { sessions, calls } = setup()
    const page = sessions.attach(note, statuses().show)
    await rename(page, T2)
    page.edit("start b")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[0]).toMatchObject({ content: "start b", expected: T2 })
    calls[0].resolve(ok(T5))
    await settle()
    page.detach()
    await settle()
    expect(sessions.initial(note)).toMatchObject({ updatedAt: T5, content: "start b" })
  })

  it("a rename alone is remembered when returning", async () => {
    const { sessions } = setup()
    const page = sessions.attach(note, statuses().show)
    await rename(page, T2)
    page.detach()
    expect(sessions.initial(note).updatedAt).toBe(T2)
    const again = sessions.attach(note, statuses().show)
    expect(again.ctl.getUpdatedAt()).toBe(T2)
  })
})
