import { describe, expect, it } from "vitest"
import { EditorSelection, EditorState } from "@codemirror/state"
import { replaceContentSpec } from "@/components/editor/replace-content"

describe("replaceContentSpec", () => {
  it("clamps the cursor to the new document on a CRLF note", () => {
    const state = EditorState.create({
      doc: "abcdefg\r\nh",
      selection: EditorSelection.cursor(9),
      extensions: [EditorState.lineSeparator.of("\r\n")],
    })
    const next = state.update(replaceContentSpec(state, "a\r\nb\r\nc\r\nd")).state
    expect(next.sliceDoc()).toBe("a\r\nb\r\nc\r\nd")
    expect(next.selection.main.head).toBe(7)
  })
  it("keeps the cursor where it was when it still fits", () => {
    const state = EditorState.create({ doc: "hello world", selection: EditorSelection.cursor(3) })
    const next = state.update(replaceContentSpec(state, "goodbye")).state
    expect(next.doc.toString()).toBe("goodbye")
    expect(next.selection.main.head).toBe(3)
  })
})
