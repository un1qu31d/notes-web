import { syntaxTree } from "@codemirror/language"
import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"

/** Quote prefix, indent, marker (bullet or number + delimiter), its spacing, then an optional task box. */
const item = /^((?:[ \t]*>[ \t]?)*)([ \t]*)(?:([-*+])|(\d{1,9})([.)]))([ \t]+|$)(\[[ xX]\](?:[ \t]+|$))?/

/**
 * What Enter does. It only ever changes the cursor's line:
 * - in a list item with text: a line break plus the next marker (same indent, quote prefix and
 *   bullet; the next number with the same delimiter; an open `[ ]` box for tasks);
 * - in an item that is only its marker: removes that marker (leaves the list);
 * - anywhere else (and in code blocks or frontmatter, or with several or non-empty selections):
 *   exactly a line break, with nothing trimmed or indented.
 * Later items are never renumbered, and no other line is touched.
 */
export function continueMarkup(state: EditorState): TransactionSpec {
  const plain: TransactionSpec = { ...state.replaceSelection(state.lineBreak), scrollIntoView: true, userEvent: "input" }
  const { ranges } = state.selection
  if (ranges.length !== 1 || !ranges[0].empty) return plain

  const pos = ranges[0].head
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent)
    if (/^(FencedCode|CodeBlock|Frontmatter|HTMLBlock|CommentBlock)$/.test(node.name)) return plain

  const line = state.doc.lineAt(pos)
  const match = item.exec(line.text)
  if (!match) return plain
  const [prefix, quote, indent, bullet, number, delimiter, spacing, task] = match
  if (pos - line.from < prefix.length) return plain

  if (line.text.slice(prefix.length).trim() === "") {
    // Only the marker: drop it (and its indent), keep any quote prefix.
    const from = line.from + quote.length
    return { changes: { from, to: line.to }, selection: EditorSelection.cursor(from), userEvent: "delete" }
  }

  const space = spacing || " "
  const marker = bullet ?? `${Number(number) + 1}${delimiter}`
  const insert = `${state.lineBreak}${quote}${indent}${marker}${space}${task ? "[ ] " : ""}`
  return {
    changes: { from: pos, insert },
    selection: EditorSelection.cursor(pos + state.toText(insert).length),
    scrollIntoView: true,
    userEvent: "input",
  }
}
