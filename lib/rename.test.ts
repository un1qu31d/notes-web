import { describe, expect, it, vi } from "vitest"
import type { SaveResult } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"
import { renameNote } from "@/lib/rename"

const ok: SaveResult = { ok: true, updatedAt: "t2", title: "New", folder: "" }

function setup(result: SaveResult) {
  const order: string[] = []
  const deps = {
    flush: vi.fn(async () => void order.push("flush")),
    getUpdatedAt: vi.fn(() => "t1"),
    save: vi.fn(async (...args: [title: string, expected: string]) => (void args, order.push("save"), result)),
    setUpdatedAt: vi.fn(),
    pause: vi.fn(),
  }
  return { deps, order }
}

describe("renameNote", () => {
  it("flushes content first, then saves the title against the current expectation", async () => {
    const { deps, order } = setup(ok)
    const r = await renameNote(deps, "New")
    expect(order).toEqual(["flush", "save"])
    expect(deps.save).toHaveBeenCalledWith("New", "t1")
    expect(deps.setUpdatedAt).toHaveBeenCalledWith("t2")
    expect(r).toEqual({ ok: true, title: "New" })
  })

  it("pauses with the conflict bar on a conflict", async () => {
    const { deps } = setup({ ok: false, kind: "conflict", message: "changed" })
    expect(await renameNote(deps, "New")).toEqual({ ok: false, message: "changed" })
    expect(deps.pause).toHaveBeenCalledWith("conflict", "changed")
    expect(deps.setUpdatedAt).not.toHaveBeenCalled()
  })

  it("pauses as gone when the note was deleted", async () => {
    const { deps } = setup({ ok: false, kind: "gone", message: "deleted" })
    await renameNote(deps, "New")
    expect(deps.pause).toHaveBeenCalledWith("gone", "deleted")
  })

  it("leaves other failures inline", async () => {
    const { deps } = setup({ ok: false, kind: "exists", message: "A note with that name already exists here" })
    expect(await renameNote(deps, "New")).toEqual({ ok: false, message: "A note with that name already exists here" })
    expect(deps.pause).not.toHaveBeenCalled()
  })

  it("reports a thrown save as unreachable", async () => {
    const { deps } = setup(ok)
    deps.save.mockRejectedValue(new Error("x"))
    expect(await renameNote(deps, "New")).toEqual({ ok: false, message: UNREACHABLE })
  })
})
