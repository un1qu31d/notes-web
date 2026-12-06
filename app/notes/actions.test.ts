import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@un1qu31d/notes-sdk", () => ({ notesList: vi.fn(), notesUpdate: vi.fn() }))
vi.mock("next/cache", () => ({ refresh: vi.fn() }))
vi.mock("@/lib/notes-client", () => ({}))
vi.mock("@/lib/folders", () => ({ getFolders: vi.fn() }))

import { notesList, notesUpdate } from "@un1qu31d/notes-sdk"
import { refresh } from "next/cache"
import { resolveWikilink, saveNote } from "@/app/notes/actions"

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
