import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state"

/**
 * Replace the whole document with `content` in one transaction, keeping the cursor where it was
 * (clamped to the new length). The length is the document's, where a line break counts as one,
 * not `content.length`: with a "\r\n" separator those differ.
 */
export function replaceContentSpec(state: EditorState, content: string): TransactionSpec {
  const text = state.toText(content)
  const head = Math.min(state.selection.main.head, text.length)
  return { changes: { from: 0, to: state.doc.length, insert: text }, selection: EditorSelection.cursor(head) }
}
