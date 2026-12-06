import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@un1qu31d/notes-sdk", () => ({ notesList: vi.fn(), notesUpdate: vi.fn(), notesFindOne: vi.fn(), notesCreate: vi.fn(), notesRemove: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`) }) }))
vi.mock("next/cache", () => ({ refresh: vi.fn() }))
vi.mock("@/lib/notes-client", () => ({}))
vi.mock("@/lib/folders", () => ({ getFolders: vi.fn() }))
vi.mock("@/lib/notes", async (orig) => ({ ...(await orig<typeof import("@/lib/notes")>()), getFolderNotes: vi.fn() }))

import { notesCreate, notesFindOne, notesList, notesRemove, notesUpdate } from "@un1qu31d/notes-sdk"
import { getFolders } from "@/lib/folders"
import { refresh } from "next/cache"
import { UNREACHABLE } from "@/lib/api-errors"
import { getFolderNotes } from "@/lib/notes"
import { redirect } from "next/navigation"
import { createNote, deleteNote, loadNote, resolveWikilink, restoreNote, saveNote } from "@/app/notes/actions"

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

const res = (status: number) => new Response(null, { status })
const err = (statusCode: number, code: string, message = "boom", issues?: { message: string }[]) => ({
  statusCode,
  code,
  message,
  issues,
})

describe("saveNote", () => {
  beforeEach(() => {
    vi.mocked(notesUpdate).mockReset()
    vi.mocked(refresh).mockReset()
  })
  const mockUpdate = (v: unknown) => vi.mocked(notesUpdate).mockResolvedValue(v as never)

  it("returns ok with the new updatedAt, title and folder", async () => {
    mockUpdate({ data: { updatedAt: "T2", title: "A", folder: "f" }, response: res(200) })
    expect(await saveNote(1, { content: "x" }, "T1")).toEqual({ ok: true, updatedAt: "T2", title: "A", folder: "f" })
    expect(refresh).not.toHaveBeenCalled()
  })

  it("sends content exactly as given", async () => {
    mockUpdate({ data: { updatedAt: "T2", title: "A", folder: "" }, response: res(200) })
    await saveNote(1, { content: "  x\r\n" }, "T1")
    expect(vi.mocked(notesUpdate).mock.calls[0][0]?.body?.content).toBe("  x\r\n")
  })

  it("sends expectedUpdatedAt and id", async () => {
    mockUpdate({ data: { updatedAt: "T2", title: "A", folder: "" }, response: res(200) })
    await saveNote(7, { content: "x" }, "T1")
    expect(notesUpdate).toHaveBeenCalledWith({ path: { id: 7 }, body: { content: "x", expectedUpdatedAt: "T1" } })
  })

  it.each([["title"], ["folder"]])("refreshes when %s is in the patch", async (k) => {
    mockUpdate({ data: { updatedAt: "T2", title: "A", folder: "" }, response: res(200) })
    await saveNote(1, { [k]: "v" }, "T1")
    expect(refresh).toHaveBeenCalledOnce()
  })

  it("does not refresh on failure", async () => {
    mockUpdate({ error: err(409, "CONCURRENT_MODIFICATION"), response: res(409) })
    await saveNote(1, { title: "v" }, "T1")
    expect(refresh).not.toHaveBeenCalled()
  })

  it("maps CONCURRENT_MODIFICATION to conflict", async () => {
    mockUpdate({ error: err(409, "CONCURRENT_MODIFICATION", "changed"), response: res(409) })
    expect(await saveNote(1, { content: "x" }, "T1")).toMatchObject({ ok: false, kind: "conflict" })
  })

  it("maps 404 to gone", async () => {
    mockUpdate({ error: err(404, "NOTE_NOT_FOUND", "gone"), response: res(404) })
    expect(await saveNote(1, { content: "x" }, "T1")).toMatchObject({ ok: false, kind: "gone" })
  })

  it("maps NOTE_ALREADY_EXISTS to exists", async () => {
    mockUpdate({ error: err(409, "NOTE_ALREADY_EXISTS"), response: res(409) })
    expect(await saveNote(1, { title: "x" }, "T1")).toEqual({
      ok: false,
      kind: "exists",
      message: "A note with that name already exists here",
    })
  })

  it("maps 400 to invalid with the issues joined", async () => {
    mockUpdate({
      error: err(400, "VALIDATION_FAILED", "bad", [{ message: "Too long" }, { message: "Bad char" }]),
      response: res(400),
    })
    expect(await saveNote(1, { title: "x" }, "T1")).toEqual({ ok: false, kind: "invalid", message: "Too long. Bad char" })
  })

  it("maps 413 to invalid", async () => {
    mockUpdate({ error: err(413, "PAYLOAD_TOO_LARGE", "Too big"), response: res(413) })
    expect(await saveNote(1, { content: "x" }, "T1")).toEqual({ ok: false, kind: "invalid", message: "Too big" })
  })

  it("maps a missing response to unreachable", async () => {
    mockUpdate({ error: new Error("fetch failed"), response: undefined })
    expect(await saveNote(1, { content: "x" }, "T1")).toMatchObject({ ok: false, kind: "unreachable" })
  })

  it("maps a thrown error to unreachable", async () => {
    vi.mocked(notesUpdate).mockRejectedValue(new Error("network"))
    expect(await saveNote(1, { content: "x" }, "T1")).toMatchObject({ ok: false, kind: "unreachable" })
  })

  it("maps 5xx to server", async () => {
    mockUpdate({ error: err(500, "INTERNAL", "oops"), response: res(500) })
    expect(await saveNote(1, { content: "x" }, "T1")).toEqual({ ok: false, kind: "server", message: "oops" })
  })

  it("maps a 2xx without updatedAt to server", async () => {
    mockUpdate({ data: {}, response: res(200) })
    expect(await saveNote(1, { content: "x" }, "T1")).toMatchObject({ ok: false, kind: "server" })
  })

  it.each([
    ["zero id", [0, { content: "x" }, "T"]],
    ["fractional id", [1.5, { content: "x" }, "T"]],
    ["string id", ["1", { content: "x" }, "T"]],
    ["non-string expectedUpdatedAt", [1, { content: "x" }, 5]],
    ["null patch", [1, null, "T"]],
    ["empty patch", [1, {}, "T"]],
    ["non-string content", [1, { content: 5 }, "T"]],
    ["non-string title", [1, { title: {} }, "T"]],
    ["non-string folder", [1, { folder: null }, "T"]],
  ])("rejects %s without calling the API", async (_n, args) => {
    const r = await saveNote(...(args as Parameters<typeof saveNote>))
    expect(r).toEqual({ ok: false, kind: "invalid", message: "Invalid save request" })
    expect(notesUpdate).not.toHaveBeenCalled()
  })
})

describe("loadNote", () => {
  beforeEach(() => vi.mocked(notesFindOne).mockReset())
  const note = { id: 3, title: "A", folder: "f", content: "theirs", updatedAt: "T5" }

  it("returns the note", async () => {
    vi.mocked(notesFindOne).mockResolvedValue({ data: note, response: res(200) } as never)
    expect(await loadNote(3)).toEqual({ ok: true, note })
    expect(notesFindOne).toHaveBeenCalledWith({ path: { id: 3 } })
  })

  it("says so when the note is gone", async () => {
    vi.mocked(notesFindOne).mockResolvedValue({ error: err(404, "NOTE_NOT_FOUND", "Note not found"), response: res(404) } as never)
    expect(await loadNote(3)).toEqual({ ok: false, gone: true, message: "This note was deleted somewhere else." })
  })

  it("returns the API's message on other errors", async () => {
    vi.mocked(notesFindOne).mockResolvedValue({ error: err(500, "INTERNAL_ERROR", "Kaput"), response: res(500) } as never)
    expect(await loadNote(3)).toEqual({ ok: false, message: "Kaput" })
  })

  it("handles an unreachable API (no response, or a throw)", async () => {
    vi.mocked(notesFindOne).mockResolvedValueOnce({ error: new TypeError("fetch failed") } as never)
    expect(await loadNote(3)).toMatchObject({ ok: false, message: expect.stringContaining("Couldn't reach") })
    vi.mocked(notesFindOne).mockRejectedValueOnce(new Error("boom"))
    expect(await loadNote(3)).toMatchObject({ ok: false, message: expect.stringContaining("Couldn't reach") })
  })

  it("rejects a malformed note", async () => {
    vi.mocked(notesFindOne).mockResolvedValue({ data: { id: 3 }, response: res(200) } as never)
    expect(await loadNote(3)).toMatchObject({ ok: false })
  })

  it.each([[0], [-1], [1.5], ["3"], [null]])("rejects id %j without calling the API", async (id) => {
    expect(await loadNote(id as number)).toEqual({ ok: false, message: "Invalid note" })
    expect(notesFindOne).not.toHaveBeenCalled()
  })
})

describe("restoreNote", () => {
  beforeEach(() => {
    vi.mocked(notesCreate).mockReset()
    vi.mocked(refresh).mockReset()
    vi.mocked(getFolders).mockReset()
    vi.mocked(getFolders).mockResolvedValue([{ id: 9, path: "f" }] as never)
  })
  const created = (title: string) => ({ data: { id: 12, title, folder: "f", content: "mine", updatedAt: "T1" }, response: res(201) })
  const exists = { error: err(409, "NOTE_ALREADY_EXISTS", "exists"), response: res(409) }

  it("creates the note in its folder with the user's text and returns its href", async () => {
    vi.mocked(notesCreate).mockResolvedValue(created("Plan") as never)
    expect(await restoreNote("f", "Plan", "mine")).toEqual({ ok: true, href: "/folders/9/notes/12", id: 12, updatedAt: "T1" })
    expect(notesCreate).toHaveBeenCalledWith({ body: { folder: "f", title: "Plan", content: "mine" } })
    expect(refresh).toHaveBeenCalled()
  })

  it("retries once as '{title} (restored)' when the title is taken", async () => {
    vi.mocked(notesCreate).mockResolvedValueOnce(exists as never).mockResolvedValueOnce(created("Plan (restored)") as never)
    expect(await restoreNote("f", "Plan", "mine")).toEqual({ ok: true, href: "/folders/9/notes/12", id: 12, updatedAt: "T1" })
    expect(vi.mocked(notesCreate).mock.calls[1][0]).toEqual({ body: { folder: "f", title: "Plan (restored)", content: "mine" } })
  })

  it("gives up if '{title} (restored)' is taken too", async () => {
    vi.mocked(notesCreate).mockResolvedValue(exists as never)
    expect(await restoreNote("f", "Plan", "mine")).toEqual({ ok: false, message: "A note with that name already exists here" })
    expect(notesCreate).toHaveBeenCalledTimes(2)
  })

  it("returns the API's message on other errors, without retrying", async () => {
    vi.mocked(notesCreate).mockResolvedValue({ error: err(400, "VALIDATION_FAILED", "bad", [{ message: "Invalid frontmatter" }]), response: res(400) } as never)
    expect(await restoreNote("f", "Plan", "mine")).toEqual({ ok: false, message: "Invalid frontmatter" })
    expect(notesCreate).toHaveBeenCalledTimes(1)
  })

  it("rejects a created note without an updatedAt", async () => {
    vi.mocked(notesCreate).mockResolvedValue({ data: { id: 12, title: "Plan" }, response: res(201) } as never)
    expect(await restoreNote("f", "Plan", "mine")).toMatchObject({ ok: false })
  })

  it("handles an unreachable API", async () => {
    vi.mocked(notesCreate).mockRejectedValue(new Error("boom"))
    expect(await restoreNote("f", "Plan", "mine")).toMatchObject({ ok: false, message: expect.stringContaining("Couldn't reach") })
  })

  it("still succeeds when the folder list can't be loaded (goes home)", async () => {
    vi.mocked(notesCreate).mockResolvedValue(created("Plan") as never)
    vi.mocked(getFolders).mockRejectedValue(new Error("Couldn't load folders"))
    expect(await restoreNote("f", "Plan", "mine")).toEqual({ ok: true, href: "/", id: 12, updatedAt: "T1" })
  })

  it.each([
    ["non-string folder", [1, "Plan", "x"]],
    ["non-string title", ["f", null, "x"]],
    ["non-string content", ["f", "Plan", 5]],
    ["over-long folder", ["f".repeat(1025), "Plan", "x"]],
    ["over-long title", ["f", "t".repeat(1025), "x"]],
  ])("rejects %s without calling the API", async (_n, args) => {
    expect(await restoreNote(...(args as [string, string, string]))).toEqual({ ok: false, message: "Invalid restore request" })
    expect(notesCreate).not.toHaveBeenCalled()
  })
})

describe("createNote", () => {
  const folders = [
    { id: 1, path: "", parent: null },
    { id: 4, path: "Work", parent: "" },
  ]
  beforeEach(() => {
    vi.mocked(notesCreate).mockReset()
    vi.mocked(refresh).mockReset()
    vi.mocked(redirect).mockClear()
    vi.mocked(getFolders).mockResolvedValue(folders as never)
    vi.mocked(getFolderNotes).mockReset()
    vi.mocked(getFolderNotes).mockResolvedValue({ items: [{ title: "Untitled" }], nextCursor: null } as never)
  })
  const created = { data: { id: 9, title: "Untitled 2", folder: "Work", updatedAt: "T" }, response: res(201) }

  it.each([["a string", "4"], ["zero", 0], ["negative", -1], ["fractional", 1.5], ["NaN", NaN]])(
    "rejects %s id without calling the API",
    async (_n, id) => {
      expect(await createNote(id as number)).toEqual({ error: "Invalid folder" })
      expect(notesCreate).not.toHaveBeenCalled()
    },
  )

  it("creates under the next free title in the server-known folder path, then redirects with ?new=1", async () => {
    vi.mocked(notesCreate).mockResolvedValue(created as never)
    await expect(createNote(4)).rejects.toThrow("REDIRECT:/folders/4/notes/9?new=1")
    expect(notesCreate).toHaveBeenCalledWith({ body: { folder: "Work", title: "Untitled 2", content: "" } })
    expect(refresh).toHaveBeenCalled()
  })

  it("pages through every page of titles", async () => {
    vi.mocked(getFolderNotes)
      .mockResolvedValueOnce({ items: [{ title: "Untitled" }], nextCursor: 5 } as never)
      .mockResolvedValueOnce({ items: [{ title: "Untitled 2" }], nextCursor: null } as never)
    vi.mocked(notesCreate).mockResolvedValue(created as never)
    await expect(createNote(4)).rejects.toThrow("REDIRECT")
    expect(getFolderNotes).toHaveBeenNthCalledWith(2, 4, 5)
    expect(vi.mocked(notesCreate).mock.calls[0][0]?.body?.title).toBe("Untitled 3")
  })

  it("retries once with the next title on a 409", async () => {
    vi.mocked(notesCreate)
      .mockResolvedValueOnce({ error: err(409, "NOTE_ALREADY_EXISTS"), response: res(409) } as never)
      .mockResolvedValueOnce(created as never)
    await expect(createNote(4)).rejects.toThrow("REDIRECT")
    expect(vi.mocked(notesCreate).mock.calls.map((c) => c[0]?.body?.title)).toEqual(["Untitled 2", "Untitled 3"])
  })

  it("gives up after the second 409", async () => {
    vi.mocked(notesCreate).mockResolvedValue({ error: err(409, "NOTE_ALREADY_EXISTS"), response: res(409) } as never)
    expect(await createNote(4)).toEqual({ error: "A note with that name already exists here" })
    expect(notesCreate).toHaveBeenCalledTimes(2)
    expect(redirect).not.toHaveBeenCalled()
  })

  it("errors for an unknown folder without creating", async () => {
    expect(await createNote(99)).toEqual({ error: "This folder no longer exists. It may have been deleted." })
    expect(notesCreate).not.toHaveBeenCalled()
  })

  it("reports an unreachable API", async () => {
    vi.mocked(notesCreate).mockRejectedValue(new Error("x"))
    expect(await createNote(4)).toEqual({ error: UNREACHABLE })
  })
})

describe("deleteNote", () => {
  beforeEach(() => {
    vi.mocked(notesRemove).mockReset()
    vi.mocked(refresh).mockReset()
    vi.mocked(redirect).mockClear()
  })

  it.each([["id 0", [0, 4]], ["string id", ["1", 4]], ["bad folder", [1, -2]], ["fraction", [1.5, 4]]])(
    "rejects %s without calling the API",
    async (_n, args) => {
      expect(await deleteNote(...(args as [number, number]))).toEqual({ error: "Invalid note" })
      expect(notesRemove).not.toHaveBeenCalled()
    },
  )

  it("deletes, refreshes and goes to the folder", async () => {
    vi.mocked(notesRemove).mockResolvedValue({ response: res(204) } as never)
    await expect(deleteNote(9, 4)).rejects.toThrow("REDIRECT:/folders/4")
    expect(notesRemove).toHaveBeenCalledWith({ path: { id: 9 } })
    expect(refresh).toHaveBeenCalled()
  })

  it("counts a 404 as done", async () => {
    vi.mocked(notesRemove).mockResolvedValue({ error: err(404, "NOT_FOUND"), response: res(404) } as never)
    await expect(deleteNote(9, 4)).rejects.toThrow("REDIRECT:/folders/4")
  })

  it("returns other failures", async () => {
    vi.mocked(notesRemove).mockResolvedValue({ error: err(500, "X", "boom"), response: res(500) } as never)
    expect(await deleteNote(9, 4)).toEqual({ error: "boom" })
    expect(redirect).not.toHaveBeenCalled()
  })

  it("reports an unreachable API", async () => {
    vi.mocked(notesRemove).mockRejectedValue(new Error("x"))
    expect(await deleteNote(9, 4)).toEqual({ error: UNREACHABLE })
  })
})
