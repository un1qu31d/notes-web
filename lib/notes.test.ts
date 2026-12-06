import { describe, expect, it } from "vitest"
import type { Folder, Note } from "@un1qu31d/notes-sdk"
import { nextUntitledTitle, noteHref, notePreview, pickWikilinkMatch } from "@/lib/notes"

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

describe("pickWikilinkMatch", () => {
  const n = (id: number, title: string, folder = "", aliases: string[] = []) =>
    ({ id, title, folder, path: `${folder ? folder + "/" : ""}${title}.md`, aliases }) as Note

  it("prefers a title match over an alias", () =>
    expect(pickWikilinkMatch([n(1, "Other", "", ["Plan"]), n(2, "plan")], "Plan", "")?.id).toBe(2))
  it("prefers the current folder", () =>
    expect(pickWikilinkMatch([n(1, "Plan", "A"), n(2, "Plan", "B"), n(3, "Plan", "B")], "Plan", "B")?.id).toBe(2))
  it("takes the lowest id otherwise", () =>
    expect(pickWikilinkMatch([n(5, "Plan", "A"), n(4, "Plan", "B")], "Plan", "")?.id).toBe(4))
  it("matches folder/title targets", () =>
    expect(pickWikilinkMatch([n(1, "Plan", "A"), n(2, "Plan", "B")], "B/Plan", "A")?.id).toBe(2))
  it("ignores #subpath", () => expect(pickWikilinkMatch([n(1, "Plan")], "Plan#Goals", "")?.id).toBe(1))
  it("is undefined when nothing matches", () => expect(pickWikilinkMatch([n(1, "Plan")], "Nope", "")).toBeUndefined())
})

describe("nextUntitledTitle", () => {
  it("is Untitled when nothing is taken", () => expect(nextUntitledTitle([])).toBe("Untitled"))
  it("compares case-insensitively", () => expect(nextUntitledTitle(["untitled"])).toBe("Untitled 2"))
  it("counts up", () => expect(nextUntitledTitle(["Untitled", "Untitled 2"])).toBe("Untitled 3"))
  it("fills a gap", () => expect(nextUntitledTitle(["Untitled", "Untitled 3"])).toBe("Untitled 2"))
  it("ignores other titles", () => expect(nextUntitledTitle(["Untitled notes", "Plan"])).toBe("Untitled"))
})
