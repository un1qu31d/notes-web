import { describe, expect, it } from "vitest"
import { EditorSelection, EditorState } from "@codemirror/state"
import { markdown } from "@codemirror/lang-markdown"
import { GFM } from "@lezer/markdown"
import { continueMarkup } from "@/components/editor/continue-markup"
import { wikilinks } from "@/components/editor/wikilink"

/** Press Enter with the cursor at `|` in `doc`; returns the new text with `|` at the cursor. */
function enter(doc: string) {
  const at = doc.indexOf("|")
  const state = EditorState.create({
    doc: doc.replace("|", ""),
    selection: EditorSelection.cursor(at),
    extensions: [markdown({ extensions: [GFM, wikilinks] })],
  })
  const next = state.update(continueMarkup(state)).state
  const head = next.selection.main.head
  const text = next.doc.toString()
  return text.slice(0, head) + "|" + text.slice(head)
}

describe("continueMarkup", () => {
  it("continues a bullet item", () => expect(enter("- one|")).toBe("- one\n- |"))
  it("keeps the bullet character", () => expect(enter("* one|\n")).toBe("* one\n* |\n"))
  it("numbers the next ordered item", () => expect(enter("3. three|")).toBe("3. three\n4. |"))
  it("keeps a ) delimiter", () => expect(enter("1) one|")).toBe("1) one\n2) |"))
  it("continues a task with an open box", () => expect(enter("- [x] done|")).toBe("- [x] done\n- [ ] |"))
  it("keeps a nested item's indent", () => expect(enter("- a\n  - b|")).toBe("- a\n  - b\n  - |"))
  it("continues a list inside a quote", () => expect(enter("> - a|")).toBe("> - a\n> - |"))
  it("moves the text after the cursor to the new item", () => expect(enter("- ab|cd")).toBe("- ab\n- |cd"))

  it.each([
    ["- |", "|"],
    ["1. |", "|"],
    ["- [ ] |", "|"],
    ["- a\n  - |", "- a\n|"],
  ])("exits the list from a marker-only item %j", (doc, out) => expect(enter(doc)).toBe(out))

  it("inserts exactly a line break in a paragraph, keeping spaces after the cursor", () =>
    expect(enter("text|   \nmore")).toBe("text\n|   \nmore"))
  it("doesn't indent or continue anything in a plain paragraph", () =>
    expect(enter("  indented|")).toBe("  indented\n|"))
  it("inserts a plain line break inside a code block", () =>
    expect(enter("```\n- a|\n```")).toBe("```\n- a\n|\n```"))

  it("never renumbers later items or loosens the list", () =>
    expect(enter("1. a|\n2. b\n3. c")).toBe("1. a\n2. |\n2. b\n3. c"))
  it("never touches the quote lines around it", () => expect(enter(">\n>|")).toBe(">\n>\n|"))

  it("keeps a CRLF note's line breaks", () => {
    const state = EditorState.create({
      doc: "- a\r\n- b",
      selection: EditorSelection.cursor(7),
      extensions: [EditorState.lineSeparator.of("\r\n")],
    })
    expect(state.update(continueMarkup(state)).state.sliceDoc()).toBe("- a\r\n- b\r\n- ")
  })
})
