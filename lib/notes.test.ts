import { describe, expect, it } from "vitest"
import type { Folder } from "@un1qu31d/notes-sdk"
import { noteHref, notePreview } from "@/lib/notes"

describe("notePreview", () => {
  it("skips frontmatter and blank lines", () =>
    expect(notePreview("---\ntags: [a]\n---\n\n# Goals\nShip it")).toBe("Goals"))
  it("strips inline markup and wikilink brackets", () =>
    expect(notePreview("**Ship** the [[Roadmap|plan]] and [docs](http://x) `now`")).toBe(
      "Ship the plan and docs now",
    ))
  it("strips list and task markers", () => expect(notePreview("- [ ] Call Sam")).toBe("Call Sam"))
  it("is empty for an empty note", () => expect(notePreview("")).toBe(""))
})

describe("noteHref", () => {
  it("uses the note's actual folder", () =>
    expect(noteHref([{ id: 3, path: "Projects", parent: "" } as Folder], { id: 9, folder: "Projects" })).toBe(
      "/folders/3/notes/9",
    ))
})
