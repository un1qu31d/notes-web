import { describe, expect, it, vi } from "vitest"
import type { SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"
import { renameNote } from "@/lib/rename"

const ok: SaveResult = { ok: true, updatedAt: "t2", title: "New", folder: "" }

function setup(result: SaveResult) {
  const save = vi.fn(async (...args: [title: string, expected: string]) => (void args, result))
  const runExclusive = vi.fn((write: (expected: string) => Promise<SaveResult>) => write("t1"))
  return { deps: { runExclusive, save }, save }
}

describe("renameNote", () => {
  it("saves the title against the expectation the autosave hands it", async () => {
    const { deps, save } = setup(ok)
    expect(await renameNote(deps, "New")).toEqual({ ok: true, title: "New" })
    expect(save).toHaveBeenCalledWith("New", "t1")
  })

  it("returns the failure message", async () => {
    const { deps } = setup({ ok: false, kind: "exists", message: "A note with that name already exists here" })
    expect(await renameNote(deps, "New")).toEqual({ ok: false, message: "A note with that name already exists here" })
  })

  it("reports a throw as unreachable", async () => {
    const { deps } = setup(ok)
    deps.runExclusive.mockRejectedValue(new Error("x"))
    expect(await renameNote(deps, "New")).toEqual({ ok: false, message: UNREACHABLE })
  })
})
