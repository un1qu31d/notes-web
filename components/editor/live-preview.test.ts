import { describe, expect, it } from "vitest"
import { EditorSelection, EditorState } from "@codemirror/state"
import { markdown } from "@codemirror/lang-markdown"
import { GFM } from "@lezer/markdown"
import { frontmatterRange, previewRanges, type PreviewRange } from "@/components/editor/live-preview"
import { wikilinks } from "@/components/editor/wikilink"

/** A state for `doc` with the cursor at `cursor` (default: the end of the document). */
function stateFor(doc: string, cursor = doc.length) {
  return EditorState.create({
    doc,
    selection: EditorSelection.cursor(cursor),
    extensions: [markdown({ extensions: [GFM, wikilinks] })],
  })
}

const text = (state: EditorState, r: PreviewRange) => state.sliceDoc(r.from, r.to)
const hidden = (state: EditorState, ranges: PreviewRange[]) =>
  ranges.filter((r) => r.kind === "hide").map((r) => text(state, r))
const ofKind = (ranges: PreviewRange[], kind: PreviewRange["kind"]) => ranges.filter((r) => r.kind === kind)

describe("previewRanges", () => {
  it("hides heading marks off the cursor line", () => {
    const state = stateFor("# Title\ntext")
    const ranges = previewRanges(state)
    expect(hidden(state, ranges)).toEqual(["# "])
    expect(ofKind(ranges, "heading1").map((r) => text(state, r))).toEqual(["Title"])
  })

  it("shows raw markdown on the cursor line", () => {
    const state = stateFor("# Title\ntext", 3)
    const line1 = state.doc.line(1)
    const ranges = previewRanges(state)
    expect(ranges.filter((r) => r.kind === "hide" && r.from <= line1.to)).toEqual([])
    expect(ofKind(ranges, "heading1")).toHaveLength(1)
  })

  it("keeps every line raw that a selection touches", () => {
    const doc = "**a**\n**b**\n**c**"
    const state = EditorState.create({
      doc,
      selection: EditorSelection.range(2, 9),
      extensions: [markdown({ extensions: [GFM, wikilinks] })],
    })
    // Lines 1 and 2 touch the selection; only line 3 is styled.
    expect(previewRanges(state).filter((r) => r.kind === "hide").every((r) => r.from >= 12)).toBe(true)
  })

  it("wikilink shows its alias", () => {
    const state = stateFor("See [[Roadmap#Q1|plan]]\n")
    const ranges = previewRanges(state)
    const links = ofKind(ranges, "wikilink")
    expect(links).toHaveLength(1)
    expect(links[0].data).toEqual({ target: "Roadmap", label: "plan" })
    expect(text(state, links[0])).toBe("plan")
    expect(hidden(state, ranges)).toEqual(["[[Roadmap#Q1|", "]]"])
  })

  it("wikilink without an alias shows its target", () => {
    const state = stateFor("[[Roadmap]]\n")
    const [link] = ofKind(previewRanges(state), "wikilink")
    expect(link.data).toEqual({ target: "Roadmap", label: "Roadmap" })
    expect(text(state, link)).toBe("Roadmap")
  })

  it("task item", () => {
    const state = stateFor("- [x] done\n- [ ] todo\n")
    const tasks = ofKind(previewRanges(state), "task")
    expect(tasks.map((r) => [text(state, r), r.data?.checked])).toEqual([
      ["[x]", true],
      ["[ ]", false],
    ])
  })

  it.each([
    ["strong", "**bold**", "bold", ["**", "**"]],
    ["em", "*it*", "it", ["*", "*"]],
    ["code", "`x = 1`", "x = 1", ["`", "`"]],
    ["strike", "~~gone~~", "gone", ["~~", "~~"]],
  ] as const)("%s hides its marks", (kind, doc, content, marks) => {
    const state = stateFor(`${doc}\n`)
    const ranges = previewRanges(state)
    expect(ofKind(ranges, kind).map((r) => text(state, r))).toEqual([content])
    expect(hidden(state, ranges)).toEqual(marks)
  })

  it("link shows its text and keeps the url", () => {
    const state = stateFor("[docs](https://example.com)\n")
    const ranges = previewRanges(state)
    const [link] = ofKind(ranges, "link")
    expect(text(state, link)).toBe("docs")
    expect(link.data?.href).toBe("https://example.com")
    expect(hidden(state, ranges)).toEqual(["[", "](https://example.com)"])
  })

  it("tag", () => {
    const state = stateFor("#work and #play/home")
    expect(ofKind(previewRanges(state), "tag").map((r) => text(state, r))).toEqual(["#work", "#play/home"])
    const heading = stateFor("# Heading")
    expect(ofKind(previewRanges(heading), "tag")).toEqual([])
    const numeric = stateFor("issue #123 and a#b\n")
    expect(ofKind(previewRanges(numeric), "tag")).toEqual([])
  })

  it("styles quotes, rules and code blocks", () => {
    const doc = "> quoted\n\n---\n\n```js\nlet a\n```\n"
    const state = stateFor(doc)
    const ranges = previewRanges(state)
    expect(ofKind(ranges, "quote").map((r) => text(state, r))).toEqual(["> quoted"])
    expect(ofKind(ranges, "hr").map((r) => text(state, r))).toEqual(["---"])
    expect(ofKind(ranges, "codeblock").map((r) => text(state, r))).toEqual(["```js", "let a", "```"])
    expect(hidden(state, ranges)).toEqual(["> ", "```js", "```"])
  })

  it("shows a code block's fences while the cursor is inside it", () => {
    const doc = "```js\nlet a\n```\n"
    const state = stateFor(doc, 8)
    expect(hidden(state, previewRanges(state))).toEqual([])
  })

  it("leaves frontmatter to the properties widget", () => {
    const doc = "---\ntitle: A\ntags: [x]\n---\n# Body\n"
    const state = stateFor(doc)
    expect(frontmatterRange(state.doc.toString())).toEqual({ from: 0, to: 26 })
    const ranges = previewRanges(state)
    expect(ranges.every((r) => r.from >= 26)).toBe(true)
    expect(ofKind(ranges, "heading2")).toEqual([])
    expect(ofKind(ranges, "heading1").map((r) => text(state, r))).toEqual(["Body"])
  })

  it("skips frontmatter instead of throwing if the parser's undocumented input is missing", () => {
    const frontmatter = wikilinks.parseBlock!.find((p) => typeof p !== "string" && p.name === "Frontmatter")!
    const parse = (frontmatter as { parse(cx: unknown, line: unknown): boolean }).parse
    expect(parse({ lineStart: 0 }, {})).toBe(false)
    expect(parse({ lineStart: 0, input: {} }, {})).toBe(false)
  })

  it("only treats a closed leading --- block as frontmatter", () => {
    expect(frontmatterRange("---\na: 1\n")).toBeNull()
    expect(frontmatterRange("text\n---\na: 1\n---\n")).toBeNull()
    expect(frontmatterRange("---\n---\n")).toEqual({ from: 0, to: 7 })
  })

  it("never changes the document", () => {
    const doc = "---\na: 1\n---\n# T\n- [ ] x\n**b** [[W|w]] #t [l](u)\n"
    const state = stateFor(doc)
    previewRanges(state)
    expect(state.doc.toString()).toBe(doc)
  })
})
