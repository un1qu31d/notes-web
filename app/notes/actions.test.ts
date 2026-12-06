import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@un1qu31d/notes-sdk", () => ({ notesList: vi.fn() }))
vi.mock("@/lib/notes-client", () => ({}))
vi.mock("@/lib/folders", () => ({ getFolders: vi.fn() }))

import { notesList } from "@un1qu31d/notes-sdk"
import { resolveWikilink } from "@/app/notes/actions"

describe("resolveWikilink input validation", () => {
  beforeEach(() => vi.mocked(notesList).mockClear())

  it.each([
    ["non-string target", [123, ""]],
    ["object target", [{ split: 1 }, ""]],
    ["non-string folder", ["Plan", null]],
    ["over-long target", ["a".repeat(1025), ""]],
    ["over-long folder", ["Plan", "f".repeat(1025)]],
  ])("rejects %s without calling the API", async (_n, args) => {
    const r = await resolveWikilink(...(args as [string, string]))
    expect(r).toEqual({ error: "Invalid link" })
    expect(notesList).not.toHaveBeenCalled()
  })
})
