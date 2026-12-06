import { describe, expect, it, vi } from "vitest"
import type { Note } from "@un1qu31d/notes-sdk"
import { conflictKind, keepMine, loadLatest, restoreHere } from "@/lib/conflict"

const theirs = { id: 3, content: "theirs", updatedAt: "T5" } as Note

describe("conflictKind", () => {
  it("shows a bar only for conflict and gone pauses", () => {
    expect(conflictKind({ state: "paused", reason: "conflict", message: "m" })).toBe("conflict")
    expect(conflictKind({ state: "paused", reason: "gone", message: "m" })).toBe("gone")
    expect(conflictKind({ state: "paused", reason: "invalid", message: "m" })).toBeNull()
    expect(conflictKind({ state: "saved" })).toBeNull()
    expect(conflictKind({ state: "retrying", attempt: 1 })).toBeNull()
  })
})

/** Records the order steps happen in. */
function loadLatestDeps(over: Partial<Parameters<typeof loadLatest>[0]> = {}) {
  const log: string[] = []
  let text = "mine"
  const deps = {
    text: () => text,
    copy: vi.fn(async (t: string) => void log.push(`copy:${t}`)),
    showText: vi.fn(async (t: string) => void log.push(`dialog:${t}`)),
    load: vi.fn(async () => (log.push("load"), { ok: true as const, note: theirs })),
    replace: vi.fn((c: string) => void log.push(`replace:${c}`)),
    resume: vi.fn((u: string, c?: string) => void log.push(`resume:${u}:${c}`)),
    refresh: vi.fn(() => void log.push("refresh")),
    ...over,
  }
  return { deps, log, type: (t: string) => (text = t) }
}

describe("loadLatest", () => {
  it("copies the user's text, then loads, replaces and resumes with the loaded text", async () => {
    const { deps, log } = loadLatestDeps()
    expect(await loadLatest(deps)).toEqual({ ok: true, copied: true })
    expect(log).toEqual(["copy:mine", "load", "replace:theirs", "resume:T5:theirs", "refresh"])
    expect(deps.showText).not.toHaveBeenCalled()
  })

  it("shows the text in a dialog when the clipboard is denied, and waits for it to close", async () => {
    const { deps, log } = loadLatestDeps({
      copy: vi.fn(async () => {
        throw new DOMException("denied", "NotAllowedError")
      }),
    })
    expect(await loadLatest(deps)).toEqual({ ok: true, copied: false })
    expect(log).toEqual(["dialog:mine", "load", "replace:theirs", "resume:T5:theirs", "refresh"])
  })

  it("changes nothing if loading fails", async () => {
    const { deps, log } = loadLatestDeps({ load: vi.fn(async () => ({ ok: false as const, message: "Nope" })) })
    expect(await loadLatest(deps)).toEqual({ ok: false, message: "Nope" })
    expect(log).toEqual(["copy:mine"])
    expect(deps.replace).not.toHaveBeenCalled()
    expect(deps.resume).not.toHaveBeenCalled()
    expect(deps.refresh).not.toHaveBeenCalled()
  })

  it("passes on that the note is gone", async () => {
    const { deps } = loadLatestDeps({ load: vi.fn(async () => ({ ok: false as const, gone: true as const, message: "Gone" })) })
    expect(await loadLatest(deps)).toEqual({ ok: false, gone: true, message: "Gone" })
  })

  it("copies again if the user typed while it was loading", async () => {
    const h = loadLatestDeps()
    h.deps.load = vi.fn(async () => {
      h.log.push("load")
      h.type("mine, more")
      return { ok: true as const, note: theirs }
    })
    await loadLatest(h.deps)
    expect(h.log).toEqual(["copy:mine", "load", "copy:mine, more", "replace:theirs", "resume:T5:theirs", "refresh"])
  })

  it("reports a later copy that only made it to the dialog as not copied", async () => {
    const h = loadLatestDeps()
    h.deps.copy = vi.fn(async (t: string) => {
      if (t !== "mine") throw new Error("denied")
      h.log.push(`copy:${t}`)
    })
    h.deps.load = vi.fn(async () => (h.type("mine2"), { ok: true as const, note: theirs }))
    expect(await loadLatest(h.deps)).toEqual({ ok: true, copied: false })
    expect(h.deps.showText).toHaveBeenCalledWith("mine2")
  })
})

describe("keepMine", () => {
  it("loads the latest updatedAt, resumes without content, then flushes", async () => {
    const log: string[] = []
    const r = await keepMine({
      load: async () => (log.push("load"), { ok: true, note: theirs }),
      resume: (...a: string[]) => void log.push(`resume:${a[0]}:${a[1]}`),
      flush: async () => void log.push("flush"),
    })
    expect(r).toEqual({ ok: true })
    expect(log).toEqual(["load", "resume:T5:undefined", "flush"])
  })

  it("changes nothing if loading fails", async () => {
    const resume = vi.fn()
    const flush = vi.fn()
    const r = await keepMine({ load: async () => ({ ok: false, gone: true, message: "Gone" }), resume, flush })
    expect(r).toEqual({ ok: false, gone: true, message: "Gone" })
    expect(resume).not.toHaveBeenCalled()
    expect(flush).not.toHaveBeenCalled()
  })
})

describe("restoreHere", () => {
  const created = { ok: true as const, href: "/folders/1/notes/9", id: 9, updatedAt: "T1" }
  function restoreDeps(over: Partial<Parameters<typeof restoreHere>[0]> = {}) {
    const log: string[] = []
    let text = "mine"
    const deps = {
      text: () => text,
      restore: vi.fn(async (c: string) => (log.push(`restore:${c}`), created)),
      save: vi.fn(async (id: number, c: string, u: string) => (log.push(`save:${id}:${c}:${u}`), { ok: true as const, updatedAt: "T2" })),
      forget: vi.fn((c: string) => void log.push(`forget:${c}`)),
      navigate: vi.fn((h: string) => void log.push(`go:${h}`)),
      ...over,
    }
    return { deps, log, type: (t: string) => (text = t) }
  }

  it("restores the editor's text, forgets the deleted note's unsaved text, then navigates", async () => {
    const { deps, log } = restoreDeps()
    expect(await restoreHere(deps)).toEqual({ ok: true })
    expect(log).toEqual(["restore:mine", "forget:mine", "go:/folders/1/notes/9"])
  })

  it("saves text typed while restoring to the new note, and only then forgets it and navigates", async () => {
    const h = restoreDeps()
    h.deps.restore = vi.fn(async (c: string) => {
      h.log.push(`restore:${c}`)
      h.type("mine, more")
      return created
    })
    expect(await restoreHere(h.deps)).toEqual({ ok: true })
    expect(h.log).toEqual(["restore:mine", "save:9:mine, more:T1", "forget:mine, more", "go:/folders/1/notes/9"])
    expect(h.deps.forget).not.toHaveBeenCalledWith("mine") // the stale text is never recorded as saved
  })

  it("keeps saving while the user keeps typing, against each save's updatedAt", async () => {
    const h = restoreDeps()
    h.deps.restore = vi.fn(async () => (h.type("m2"), created))
    let n = 0
    h.deps.save = vi.fn(async (id: number, c: string, u: string) => {
      h.log.push(`save:${c}:${u}`)
      if (n++ === 0) h.type("m3")
      return { ok: true as const, updatedAt: `S${n}` }
    })
    await restoreHere(h.deps)
    expect(h.log).toEqual(["save:m2:T1", "save:m3:S1", "forget:m3", "go:/folders/1/notes/9"])
  })

  it("if saving the newer text fails: no navigation, the error, and the old note stays unsaved", async () => {
    const h = restoreDeps()
    h.deps.restore = vi.fn(async () => (h.type("mine, more"), created))
    h.deps.save = vi.fn(async () => ({ ok: false as const, message: "Couldn't reach the server" }))
    const r = await restoreHere(h.deps)
    expect(r).toEqual({ ok: false, message: expect.stringContaining("Couldn't reach the server") })
    expect(h.deps.forget).not.toHaveBeenCalled()
    expect(h.deps.navigate).not.toHaveBeenCalled()
  })

  it("stays put with the error if restoring fails", async () => {
    const { deps } = restoreDeps({ restore: vi.fn(async () => ({ ok: false as const, message: "Taken" })) })
    expect(await restoreHere(deps)).toEqual({ ok: false, message: "Taken" })
    expect(deps.forget).not.toHaveBeenCalled()
    expect(deps.navigate).not.toHaveBeenCalled()
  })
})
