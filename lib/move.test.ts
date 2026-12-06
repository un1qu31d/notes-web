import { describe, expect, it, vi } from "vitest"
import type { SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"
import { moveNote } from "@/lib/move"

const ok: SaveResult = { ok: true, updatedAt: "t2", title: "A", folder: "Work" }

function setup(result: SaveResult) {
  const save = vi.fn(async (...args: [folder: string, expected: string]) => (void args, result))
  const runExclusive = vi.fn((write: (expected: string) => Promise<SaveResult>) => write("t1"))
  return { deps: { runExclusive, save }, save, runExclusive }
}

describe("moveNote", () => {
  it("saves the folder through the exclusive slot with its expectation", async () => {
    const { deps, save, runExclusive } = setup(ok)
    expect(await moveNote(deps, "Work")).toEqual({ ok: true, folder: "Work" })
    expect(runExclusive).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith("Work", "t1")
  })

  it("returns the failure message", async () => {
    const { deps } = setup({ ok: false, kind: "exists", message: "A note with that name already exists here" })
    expect(await moveNote(deps, "Work")).toEqual({ ok: false, message: "A note with that name already exists here" })
  })

  it("reports a throw as unreachable", async () => {
    const { deps } = setup(ok)
    deps.runExclusive.mockRejectedValue(new Error("x"))
    expect(await moveNote(deps, "Work")).toEqual({ ok: false, message: UNREACHABLE })
  })
})
