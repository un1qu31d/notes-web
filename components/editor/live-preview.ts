import { syntaxTree } from "@codemirror/language"
import { StateEffect, StateField, type EditorState } from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"
import { frontmatterRange } from "@/components/editor/wikilink"

export { frontmatterRange }

export type PreviewRange = {
  from: number
  to: number
  kind:
    | "hide"
    | "heading1"
    | "heading2"
    | "heading3"
    | "heading4"
    | "heading5"
    | "heading6"
    | "strong"
    | "em"
    | "strike"
    | "code"
    | "link"
    | "wikilink"
    | "tag"
    | "quote"
    | "hr"
    | "codeblock"
    | "task"
    | "bullet"
  data?: { target?: string; href?: string; checked?: boolean; label?: string }
}

/** Set when the editor gains or loses focus (see `focusState`). */
export const setFocused = StateEffect.define<boolean>()

/**
 * Whether the editor has focus. Unfocused, the selection doesn't count, so a note that was just
 * opened looks finished everywhere (the cursor starts at the top). Without this field (tests), the
 * selection always counts.
 */
export const focusState = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setFocused)) value = e.value
    return value
  },
})

const headingLevel: Record<string, PreviewRange["kind"]> = {
  ATXHeading1: "heading1",
  ATXHeading2: "heading2",
  ATXHeading3: "heading3",
  ATXHeading4: "heading4",
  ATXHeading5: "heading5",
  ATXHeading6: "heading6",
  SetextHeading1: "heading1",
  SetextHeading2: "heading2",
}

const inlineKinds: Record<string, { kind: PreviewRange["kind"]; mark: string }> = {
  StrongEmphasis: { kind: "strong", mark: "EmphasisMark" },
  Emphasis: { kind: "em", mark: "EmphasisMark" },
  Strikethrough: { kind: "strike", mark: "StrikethroughMark" },
  InlineCode: { kind: "code", mark: "CodeMark" },
}

/**
 * What the live preview should draw over the Markdown in `state`: text to hide, and text or lines to
 * style. Lines that touch a selection range keep all their Markdown visible (no `hide`, `task`,
 * `bullet` or `hr`); styling that doesn't hide anything still applies there. Frontmatter is left
 * out: it has its own widget. Only the document between `from` and `to` is walked (default: all).
 *
 * Pure: reads the state and its syntax tree, never changes the document.
 */
export function previewRanges(state: EditorState, from = 0, to = state.doc.length): PreviewRange[] {
  const doc = state.doc
  const out: PreviewRange[] = []
  const focused = state.field(focusState, false) ?? true

  // Each selection range, widened to whole lines.
  const active = focused
    ? state.selection.ranges.map((r) => ({ from: doc.lineAt(r.from).from, to: doc.lineAt(r.to).to }))
    : []
  /** Whether any line from `a` to `b` touches a selection range. */
  const touches = (a: number, b: number) => active.some((r) => r.from <= b && r.to >= a)

  const hide = (a: number, b: number, owner: { from: number; to: number } = { from: a, to: b }) => {
    if (b > a && !touches(owner.from, owner.to)) out.push({ from: a, to: b, kind: "hide" })
  }
  const lineRanges = (node: SyntaxNode, kind: PreviewRange["kind"]) => {
    for (let pos = node.from; pos <= node.to; ) {
      const line = doc.lineAt(pos)
      out.push({ from: line.from, to: line.to, kind })
      pos = line.to + 1
    }
  }
  const children = (node: SyntaxNode, name: string) => node.getChildren(name)

  const fm = frontmatterRange(doc.sliceString(0, Math.min(doc.length, 64 * 1024)))
  const quoteLines = new Set<number>()

  syntaxTree(state).iterate({
    from,
    to,
    enter(ref) {
      const node = ref.node
      const name = node.name
      if (fm && node.from < fm.to) return name === "Document" ? undefined : false

      const heading = headingLevel[name]
      if (heading) {
        const marks = children(node, "HeaderMark")
        if (name.startsWith("ATX")) {
          const open = marks[0]
          let start = open ? open.to : node.from
          while (start < node.to && /[ \t]/.test(doc.sliceString(start, start + 1))) start++
          if (open) hide(open.from, start, node)
          const closing = marks.length > 1 ? marks[marks.length - 1] : null
          let end = node.to
          if (closing && closing.from >= start) {
            end = closing.from
            while (end > start && /[ \t]/.test(doc.sliceString(end - 1, end))) end--
            hide(end, closing.to, node)
          }
          const styledFrom = touches(node.from, node.to) ? node.from : start
          if (end > styledFrom) out.push({ from: styledFrom, to: end, kind: heading })
        } else {
          // Setext: style the text; its underline stays as written.
          const underline = marks[marks.length - 1]
          const end = underline ? doc.lineAt(underline.from).from - 1 : node.to
          if (end > node.from) out.push({ from: node.from, to: end, kind: heading })
        }
        return
      }

      const inline = inlineKinds[name]
      if (inline) {
        const marks = children(node, inline.mark)
        if (marks.length >= 2) {
          const open = marks[0]
          const close = marks[marks.length - 1]
          if (close.from > open.to) out.push({ from: open.to, to: close.from, kind: inline.kind })
          hide(open.from, open.to, node)
          hide(close.from, close.to, node)
        }
        return name === "InlineCode" ? false : undefined
      }

      switch (name) {
        case "Link": {
          const marks = children(node, "LinkMark")
          const url = node.getChild("URL")
          // Only inline links `[text](url)`; reference links stay as written.
          if (marks.length < 2 || !url || marks[0].from !== node.from) return
          const textEnd = marks[1].from
          const href = doc.sliceString(url.from, url.to)
          if (textEnd > marks[0].to) out.push({ from: marks[0].to, to: textEnd, kind: "link", data: { href } })
          hide(marks[0].from, marks[0].to, node)
          hide(textEnd, node.to, node)
          return
        }
        case "Autolink": {
          // `<https://…>`
          const url = node.getChild("URL")
          if (!url) return false
          out.push({ from: url.from, to: url.to, kind: "link", data: { href: doc.sliceString(url.from, url.to) } })
          hide(node.from, url.from, node)
          hide(url.to, node.to, node)
          return false
        }
        case "URL": {
          // A bare URL (GFM autolink); the ones inside links were handled with their link.
          const parent = node.parent?.name
          if (parent === "Link" || parent === "Autolink" || parent === "Image" || parent === "LinkReference") return
          const href = doc.sliceString(node.from, node.to)
          out.push({ from: node.from, to: node.to, kind: "link", data: { href } })
          return
        }
        case "WikiLink": {
          const raw = doc.sliceString(node.from, node.to)
          if (raw.startsWith("!")) return false // embeds stay as written for now
          if (touches(node.from, node.to)) return false
          const inner = raw.slice(2, -2)
          const pipe = inner.indexOf("|")
          const path = pipe < 0 ? inner : inner.slice(0, pipe)
          const target = path.split("#")[0].trim()
          const labelFrom = pipe < 0 ? node.from + 2 : node.from + 2 + pipe + 1
          const labelTo = node.to - 2
          const label = doc.sliceString(labelFrom, labelTo)
          if (labelTo <= labelFrom || !target) return false
          hide(node.from, labelFrom, node)
          hide(labelTo, node.to, node)
          out.push({ from: labelFrom, to: labelTo, kind: "wikilink", data: { target, label } })
          return false
        }
        case "Tag":
          out.push({ from: node.from, to: node.to, kind: "tag" })
          return false
        case "Blockquote": {
          for (let pos = node.from; pos <= node.to; ) {
            const line = doc.lineAt(pos)
            if (!quoteLines.has(line.from)) {
              quoteLines.add(line.from)
              out.push({ from: line.from, to: line.to, kind: "quote" })
            }
            pos = line.to + 1
          }
          return
        }
        case "QuoteMark": {
          const after = doc.sliceString(node.to, node.to + 1) === " " ? 1 : 0
          hide(node.from, node.to + after)
          return
        }
        case "HorizontalRule":
          if (!touches(node.from, node.to)) out.push({ from: node.from, to: node.to, kind: "hr" })
          return
        case "ListMark": {
          const item = node.parent
          const list = item?.parent?.name
          if (touches(node.from, node.to)) return
          const task = item?.getChild("Task")?.getChild("TaskMarker")
          if (task) {
            hide(node.from, task.from)
            const checked = /\[[xX]\]/.test(doc.sliceString(task.from, task.to))
            out.push({ from: task.from, to: task.to, kind: "task", data: { checked } })
          } else if (list === "BulletList") {
            out.push({ from: node.from, to: node.to, kind: "bullet" })
          }
          return
        }
        case "FencedCode": {
          lineRanges(node, "codeblock")
          if (!touches(node.from, node.to)) {
            const marks = children(node, "CodeMark")
            const info = node.getChild("CodeInfo")
            if (marks[0]) hide(marks[0].from, info && info.from > marks[0].from ? info.to : marks[0].to, node)
            if (marks.length > 1) hide(marks[marks.length - 1].from, marks[marks.length - 1].to, node)
          }
          return false
        }
        case "CodeBlock":
          lineRanges(node, "codeblock")
          return false
        case "Image":
        case "HTMLBlock":
        case "HTMLTag":
        case "CommentBlock":
        case "LinkReference":
          return false
      }
    },
  })

  return out.sort((a, b) => a.from - b.from || a.to - b.to)
}
