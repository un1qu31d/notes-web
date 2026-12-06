import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { SaveResult } from "@/app/notes/actions"
import { createAutosave, newerSnapshot, type AutosaveStatus } from "@/lib/autosave"

type Call = { content: string; expected: string; resolve(r: SaveResult): void; reject(e: unknown): void }

/** A controller whose saves stay pending until the test resolves them. */
function setup(opts: { backoffMs?: number[]; onSaved?(content: string, updatedAt: string): void } = {}) {
  const calls: Call[] = []
  const statuses: AutosaveStatus[] = []
  const save = vi.fn(
    (content: string, expected: string) =>
      new Promise<SaveResult>((resolve, reject) => calls.push({ content, expected, resolve, reject })),
  )
  const autosave = createAutosave({ initialUpdatedAt: "t0", save, onStatus: (s) => statuses.push(s), ...opts })
  const last = () => statuses[statuses.length - 1]
  return { autosave, save, calls, statuses, last }
}

const ok = (updatedAt: string): SaveResult => ({ ok: true, updatedAt, title: "T", folder: "" })
const fail = (kind: Extract<SaveResult, { ok: false }>["kind"], message: string = kind): SaveResult => ({
  ok: false,
  kind,
  message,
})

/** Let resolved promises run their callbacks. */
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe("createAutosave", () => {
  it("debounces: one save 1000 ms after the last edit", async () => {
    const { autosave, save, last } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(600)
    autosave.edit("ab")
    await vi.advanceTimersByTimeAsync(999)
    expect(save).not.toHaveBeenCalled()
    expect(last()).toEqual({ state: "pending" })
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith("ab", "t0")
    expect(last()).toEqual({ state: "saving" })
  })

  it("coalesces edits made during an in-flight save", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("A")
    await vi.advanceTimersByTimeAsync(1000)
    autosave.edit("B")
    await vi.advanceTimersByTimeAsync(1000) // B's debounce ends while A is still in flight
    expect(save).toHaveBeenCalledTimes(1) // only one save in flight
    calls[0].resolve(ok("t1"))
    await settle()
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]).toMatchObject({ content: "B", expected: "t1" })
    calls[1].resolve(ok("t2"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
  })

  it("uses the returned updatedAt as the next expectation", async () => {
    const { autosave, calls } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(ok("t1"))
    await settle()
    autosave.edit("ab")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "ab", expected: "t1" })
  })

  it("flush() saves a pending edit immediately", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("x")
    const flushed = autosave.flush()
    expect(save).toHaveBeenCalledWith("x", "t0")
    let done = false
    void flushed.then(() => (done = true))
    await settle()
    expect(done).toBe(false) // resolves only once the save settles
    calls[0].resolve(ok("t1"))
    await settle()
    expect(done).toBe(true)
    expect(last()).toEqual({ state: "saved" })
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1) // the debounce was cancelled
  })

  it("flush() waits for an in-flight save, then saves edits made during it", async () => {
    const { autosave, calls } = setup()
    autosave.edit("A")
    await vi.advanceTimersByTimeAsync(1000)
    autosave.edit("AB")
    let done = false
    void autosave.flush().then(() => (done = true))
    calls[0].resolve(ok("t1"))
    await settle()
    expect(calls[1]).toMatchObject({ content: "AB", expected: "t1" })
    expect(done).toBe(false)
    calls[1].resolve(ok("t2"))
    await settle()
    expect(done).toBe(true)
    expect(autosave.dirty).toBe(false)
  })

  it("flush() with nothing pending resolves without saving", async () => {
    const { autosave, save } = setup()
    await autosave.flush()
    expect(save).not.toHaveBeenCalled()
  })

  it("retries unreachable/server with backoff and reports retrying", async () => {
    const { autosave, save, calls, last } = setup({ backoffMs: [100, 200] })
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("unreachable"))
    await settle()
    expect(last()).toEqual({ state: "retrying", attempt: 1 })
    autosave.edit("ab") // edits while retrying go out with the next attempt
    await vi.advanceTimersByTimeAsync(99)
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1].content).toBe("ab")
    expect(last()).toEqual({ state: "retrying", attempt: 1 }) // stays until something succeeds
    calls[1].resolve(fail("server"))
    await settle()
    expect(last()).toEqual({ state: "retrying", attempt: 2 })
    await vi.advanceTimersByTimeAsync(200)
    expect(save).toHaveBeenCalledTimes(3)
    calls[2].reject(new Error("network")) // a thrown save counts as unreachable
    await settle()
    expect(last()).toEqual({ state: "retrying", attempt: 3 })
    await vi.advanceTimersByTimeAsync(199)
    expect(save).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1) // the last delay repeats
    expect(save).toHaveBeenCalledTimes(4)
    calls[3].resolve(ok("t1"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
    expect(autosave.dirty).toBe(false)
  })

  it("uses the default backoff of 1, 2, 5, 10 s", async () => {
    const { autosave, save, calls } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    for (const [i, delay] of [1000, 2000, 5000, 10000, 10000].entries()) {
      calls[i].resolve(fail("server"))
      await settle()
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(save).toHaveBeenCalledTimes(i + 1)
      await vi.advanceTimersByTimeAsync(1)
      expect(save).toHaveBeenCalledTimes(i + 2)
    }
  })

  it("pauses on conflict and stops saving until resume()", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("conflict", "Changed elsewhere"))
    await settle()
    expect(last()).toEqual({ state: "paused", reason: "conflict", message: "Changed elsewhere" })
    autosave.edit("ab")
    await autosave.flush()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.dirty).toBe(true)
    expect(last()).toMatchObject({ state: "paused", reason: "conflict" })

    autosave.resume("t9") // Keep mine: save the current text against the latest updatedAt
    expect(calls[1]).toMatchObject({ content: "ab", expected: "t9" })
    calls[1].resolve(ok("t10"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
  })

  it("resume() without content re-sends the text even if it matches the last save (Keep mine after undo)", async () => {
    const { autosave, calls, last } = setup()
    autosave.edit("mine")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(ok("t1")) // the server held "mine"…
    await settle()
    autosave.edit("mine2")
    await vi.advanceTimersByTimeAsync(1000)
    calls[1].resolve(fail("conflict")) // …but someone else changed it since
    await settle()
    autosave.edit("mine") // undone back to the text this tab last saved
    autosave.resume("t9")
    expect(calls[2]).toMatchObject({ content: "mine", expected: "t9" }) // still overwrites theirs
    calls[2].resolve(ok("t10"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
    expect(autosave.dirty).toBe(false)
  })

  it("resume() with the loaded content makes it the saved text (Load latest)", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("mine")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("conflict"))
    await settle()
    autosave.resume("t5", "theirs")
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.dirty).toBe(false)
    expect(last()).toEqual({ state: "saved" })
    autosave.edit("theirs+")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "theirs+", expected: "t5" })
  })

  it("pauses on invalid and resumes after the next edit", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("---\na: [\n---\n")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("invalid", "Invalid frontmatter (line 2): bad"))
    await settle()
    expect(last()).toEqual({ state: "paused", reason: "invalid", message: "Invalid frontmatter (line 2): bad" })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1) // no retry loop
    expect(autosave.dirty).toBe(true)
    autosave.edit("---\na: [1]\n---\n")
    expect(last()).toEqual({ state: "pending" })
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[1]).toMatchObject({ content: "---\na: [1]\n---\n", expected: "t0" })
    calls[1].resolve(ok("t1"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
  })

  it("treats an unexpected kind (exists) as invalid", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("exists", "A note with that name already exists here"))
    await settle()
    expect(last()).toEqual({ state: "paused", reason: "invalid", message: "A note with that name already exists here" })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it("pauses on gone", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("gone", "Note not found"))
    await settle()
    expect(last()).toEqual({ state: "paused", reason: "gone", message: "Note not found" })
    autosave.edit("ab")
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.dirty).toBe(true)
  })

  it("dirty is true from edit until a save of that exact content succeeds", async () => {
    const { autosave, calls } = setup()
    expect(autosave.dirty).toBe(false)
    autosave.edit("a")
    expect(autosave.dirty).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    autosave.edit("ab") // typed while "a" is saving
    calls[0].resolve(ok("t1"))
    await settle()
    expect(autosave.dirty).toBe(true) // "a" was saved, not "ab"
    await vi.advanceTimersByTimeAsync(1000)
    calls[1].resolve(fail("server"))
    await settle()
    expect(autosave.dirty).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    calls[2].resolve(ok("t2"))
    await settle()
    expect(calls[2].content).toBe("ab")
    expect(autosave.dirty).toBe(false)
  })

  it("saves the exact text, line breaks and all", async () => {
    const { autosave, calls } = setup()
    const text = "---\r\ntags: [a]\r\n---\r\n# Hi  \r\n\ttab nbsp 🙂\r\n"
    autosave.edit(text)
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[0].content).toBe(text)
  })

  it("saves edits typed during a retry once that retry succeeds", async () => {
    const { autosave, save, calls, last } = setup({ backoffMs: [100] })
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(fail("server"))
    await settle()
    await vi.advanceTimersByTimeAsync(100) // the retry is in flight
    autosave.edit("ab")
    calls[1].resolve(ok("t1"))
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(3)
    expect(calls[2]).toMatchObject({ content: "ab", expected: "t1" })
    calls[2].resolve(ok("t2"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
  })

  it("leaves retrying when the text is undone back to what's saved", async () => {
    const { autosave, save, calls, last } = setup({ backoffMs: [100] })
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(ok("t1"))
    await settle()
    autosave.edit("ab")
    await vi.advanceTimersByTimeAsync(1000)
    calls[1].resolve(fail("unreachable"))
    await settle()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(100)
    expect(save).toHaveBeenCalledTimes(2)
    expect(last()).toEqual({ state: "saved" })
    expect(autosave.dirty).toBe(false)
  })

  it("sends a fix typed while the rejected save was in flight", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("---\na: [\n---\n")
    await vi.advanceTimersByTimeAsync(1000)
    autosave.edit("---\na: [1]\n---\n") // typed while the broken text is saving
    calls[0].resolve(fail("invalid", "Invalid frontmatter"))
    await settle()
    expect(last()).toEqual({ state: "pending" }) // not stuck showing the old error
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]).toMatchObject({ content: "---\na: [1]\n---\n", expected: "t0" })
    calls[1].resolve(ok("t1"))
    await settle()
    expect(last()).toEqual({ state: "saved" })
    expect(autosave.dirty).toBe(false)
  })

  it("sends a fix at once when its debounce already ended during the rejected save", async () => {
    const { autosave, calls } = setup()
    autosave.edit("bad")
    await vi.advanceTimersByTimeAsync(1000)
    autosave.edit("good")
    await vi.advanceTimersByTimeAsync(1000) // the fix's debounce ends while "bad" is in flight
    calls[0].resolve(fail("invalid"))
    await settle()
    expect(calls[1]).toMatchObject({ content: "good" })
  })

  it("stays paused on conflict even if newer text was typed during the save", async () => {
    const { autosave, save, calls, last } = setup()
    autosave.edit("A")
    await vi.advanceTimersByTimeAsync(1000)
    autosave.edit("B")
    calls[0].resolve(fail("conflict"))
    await settle()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(last()).toMatchObject({ state: "paused", reason: "conflict" })
  })

  it("reports each successful save through onSaved", async () => {
    const onSaved = vi.fn()
    const { autosave, calls } = setup({ onSaved })
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    calls[0].resolve(ok("t1"))
    await settle()
    expect(onSaved).toHaveBeenCalledWith("a", "t1")
    autosave.edit("ab")
    await vi.advanceTimersByTimeAsync(1000)
    calls[1].resolve(fail("server"))
    await settle()
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it("dispose() stops timers and further saves", async () => {
    const { autosave, save, calls } = setup()
    autosave.edit("a")
    autosave.dispose()
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).not.toHaveBeenCalled()
    expect(calls).toHaveLength(0)
  })
})

describe("newerSnapshot", () => {
  const prop = { updatedAt: "2026-12-06T10:00:00.000Z", content: "from page" }
  it("keeps the page's note when nothing is remembered", () => expect(newerSnapshot(prop, undefined)).toBe(prop))
  it("prefers a remembered save that's newer than the page's note", () => {
    const mem = { updatedAt: "2026-12-06T10:00:05.000Z", content: "saved later" }
    expect(newerSnapshot(prop, mem)).toBe(mem)
  })
  it("prefers the remembered text at the same updatedAt (it may hold unsaved edits)", () => {
    const mem = { updatedAt: prop.updatedAt, content: "from page + typing" }
    expect(newerSnapshot(prop, mem)).toBe(mem)
  })
  it("prefers the page's note when it's newer (changed elsewhere, then refreshed)", () => {
    const mem = { updatedAt: "2026-12-06T09:59:00.000Z", content: "older" }
    expect(newerSnapshot(prop, mem)).toBe(prop)
  })
  it("compares instants, not strings", () => {
    const mem = { updatedAt: "2026-12-06T11:00:00.000+02:00", content: "older instant" } // 09:00Z
    expect(newerSnapshot(prop, mem)).toBe(prop)
  })
  it("keeps the page's note if a time doesn't parse", () => {
    expect(newerSnapshot(prop, { updatedAt: "garbage", content: "x" })).toBe(prop)
  })
})

describe("createAutosave runExclusive", () => {
  const title = () => {
    let resolve!: (r: SaveResult) => void
    const write = vi.fn((...a: [string]) => (void a, new Promise<SaveResult>((r) => (resolve = r))))
    return { write, resolve: (r: SaveResult) => resolve(r) }
  }

  it("title saves advance the expectation", async () => {
    const { autosave, calls } = setup()
    const t = title()
    const done = autosave.runExclusive(t.write)
    await settle()
    expect(t.write).toHaveBeenCalledWith("t0")
    t.resolve(ok("t1"))
    await done
    expect(autosave.getUpdatedAt()).toBe("t1")
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls[0].expected).toBe("t1")
  })

  it("an edit made during the title save waits, then goes out with the title save's updatedAt", async () => {
    const { autosave, calls } = setup()
    const t = title()
    const done = autosave.runExclusive(t.write)
    await settle()
    autosave.edit("typed")
    await vi.advanceTimersByTimeAsync(3000)
    expect(calls).toHaveLength(0)
    expect(autosave.dirty).toBe(true)
    t.resolve(ok("t1"))
    await done
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ content: "typed", expected: "t1" })
  })

  it("a failed title save releases; the pending edit goes out with the old expectation", async () => {
    const { autosave, calls } = setup()
    const t = title()
    const done = autosave.runExclusive(t.write)
    await settle()
    autosave.edit("typed")
    await vi.advanceTimersByTimeAsync(2000)
    t.resolve(fail("exists"))
    expect(await done).toMatchObject({ ok: false, kind: "exists" })
    expect(calls[0]).toMatchObject({ content: "typed", expected: "t0" })
  })

  it("waits for a content save in flight before starting", async () => {
    const { autosave, calls } = setup()
    autosave.edit("a")
    await vi.advanceTimersByTimeAsync(1000)
    const t = title()
    const done = autosave.runExclusive(t.write)
    await settle()
    expect(t.write).not.toHaveBeenCalled()
    calls[0].resolve(ok("t1"))
    await settle()
    expect(t.write).toHaveBeenCalledWith("t1")
    t.resolve(ok("t2"))
    await done
  })

  it("a conflict pauses with the conflict reason", async () => {
    const { autosave, last, calls } = setup()
    const t = title()
    const done = autosave.runExclusive(t.write)
    await settle()
    autosave.edit("mine")
    t.resolve(fail("conflict", "changed"))
    await done
    expect(last()).toEqual({ state: "paused", reason: "conflict", message: "changed" })
    await vi.advanceTimersByTimeAsync(2000)
    expect(calls).toHaveLength(0)
  })

  it("flush() during an exclusive run waits for both", async () => {
    const { autosave, calls } = setup()
    const t = title()
    const done = autosave.runExclusive(t.write)
    await settle()
    autosave.edit("typed")
    let flushed = false
    void autosave.flush().then(() => (flushed = true))
    t.resolve(ok("t1"))
    await done
    await settle()
    expect(calls[0]).toMatchObject({ content: "typed", expected: "t1" })
    expect(flushed).toBe(false)
    calls[0].resolve(ok("t2"))
    await settle()
    expect(flushed).toBe(true)
  })
})
