"use client"

import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from "react"
import { defaultKeymap, history, historyKeymap, indentWithTab, insertNewline } from "@codemirror/commands"
import { markdown } from "@codemirror/lang-markdown"
import { syntaxTree } from "@codemirror/language"
import { Annotation, EditorState, StateField, type Range } from "@codemirror/state"
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view"
import { GFM } from "@lezer/markdown"
import { focusState, frontmatterRange, previewRanges, setFocused, type PreviewRange } from "@/components/editor/live-preview"
import { continueMarkup } from "@/components/editor/continue-markup"
import { replaceContentSpec } from "@/components/editor/replace-content"
import { editorTheme } from "@/components/editor/theme"
import { wikilinks } from "@/components/editor/wikilink"

export type NoteEditorHandle = {
  /** Replace the whole text in one transaction (e.g. "Load latest"). Doesn't call `onChange`. */
  replaceContent(content: string): void
  /** The text now, with the note's own line breaks (as `onChange` gives it). */
  getContent(): string | undefined
}

export type NoteEditorProps = {
  /** The text to start from, or a function giving it, read when the editor is created. */
  initialContent: string | (() => string)
  /** The full text after each edit, exactly as typed. */
  onChange(content: string): void
  onBlur(): void
  /** A wikilink was clicked; `target` is the note name, without `#subpath` or `|alias`. */
  onWikilink(target: string): void
  /** A task checkbox was toggled (the text has already changed and `onChange` has been called). */
  onToggleTask?(): void
  ref?: Ref<NoteEditorHandle>
}

/** Enter: continue or leave a list on the cursor's line only (see `continueMarkup`). */
function enter(view: EditorView) {
  view.dispatch(view.state.update(continueMarkup(view.state)))
  return true
}

/** Marks the transaction made by `replaceContent`. */
const replaced = Annotation.define<boolean>()

/**
 * The note's Markdown in CodeMirror, with Obsidian-style live preview. The document is the raw
 * Markdown and is never rewritten: the only edits are the user's typing and toggling a task.
 * The view is created once and destroyed on unmount; remount (`key`) to open another note.
 */
export function NoteEditor({ initialContent, onChange, onBlur, onWikilink, onToggleTask, ref }: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const changed = useEffectEvent((content: string) => onChange(content))
  const blurred = useEffectEvent(() => onBlur())
  const wikilink = useEffectEvent((target: string) => onWikilink(target))
  const toggled = useEffectEvent(() => onToggleTask?.())

  useImperativeHandle(ref, () => ({
    replaceContent(content) {
      const v = view.current
      if (!v) return
      v.dispatch({ ...replaceContentSpec(v.state, content), annotations: replaced.of(true) })
    },
    getContent: () => view.current?.state.sliceDoc(),
  }))

  useEffect(() => {
    const initial = typeof initialContent === "function" ? initialContent() : initialContent
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          // Keep the note's own line breaks: by default CodeMirror would save "\r\n" back as "\n".
          EditorState.lineSeparator.of(/\r\n/.test(initial) ? "\r\n" : "\n"),
          history(),
          // Our Enter first: the Markdown/default ones renumber lists, trim spaces and edit other lines.
          keymap.of([
            { key: "Enter", run: enter, shift: insertNewline },
            { key: "Mod-Enter", run: enter },
          ]),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdown({ extensions: [GFM, wikilinks], addKeymap: false, completeHTMLTags: false, pasteURLAsLink: false }),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Note text", spellcheck: "true" }),
          focusState,
          EditorView.focusChangeEffect.of((_state, focusing) => setFocused.of(focusing)),
          livePreview({
            onWikilink: (target) => wikilink(target),
            onToggleTask: () => toggled(),
          }),
          editorTheme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((tr) => tr.annotation(replaced)))
              changed(u.state.sliceDoc()) // sliceDoc keeps the note's line breaks
            if (u.focusChanged && !u.view.hasFocus) blurred()
          }),
        ],
      }),
    })
    view.current = v
    return () => {
      v.destroy()
      view.current = null
    }
    // Created once: later `initialContent` values are ignored (remount to load another note).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="group/editor">
      <div ref={host} />
      {/* Until the editor mounts, hold roughly its space (unstyled Markdown would flash). */}
      <pre aria-hidden className="invisible font-[inherit] leading-[1.7] whitespace-pre-wrap group-has-[.cm-editor]/editor:hidden">
        {typeof initialContent === "function" ? initialContent() : initialContent}
      </pre>
    </div>
  )
}

// ---- Live preview ----------------------------------------------------------------------------

type LivePreviewOptions = { onWikilink(target: string): void; onToggleTask(): void }

class BulletWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = "cm-lp-bullet"
    span.textContent = "•"
    return span
  }
}

class HrWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const span = document.createElement("span")
    span.className = "cm-lp-hr"
    span.setAttribute("role", "separator")
    return span
  }
}

/** A task's `[ ]`/`[x]`. Clicking it changes that one character, and nothing else. */
class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly onToggle: () => void,
  ) {
    super()
  }
  eq(other: CheckboxWidget) {
    return other.checked === this.checked
  }
  toDOM(view: EditorView) {
    const box = document.createElement("input")
    box.type = "checkbox"
    box.className = "cm-lp-task"
    box.checked = this.checked
    box.setAttribute("aria-label", this.checked ? "Mark as not done" : "Mark as done")
    box.addEventListener("mousedown", (e) => e.preventDefault()) // keep the cursor where it is
    box.addEventListener("click", (e) => {
      e.preventDefault()
      const pos = view.posAtDOM(box)
      const marker = view.state.sliceDoc(pos, pos + 3)
      if (!/^\[[ xX]\]$/.test(marker)) return
      const checked = marker[1] !== " "
      view.dispatch({ changes: { from: pos + 1, to: pos + 2, insert: checked ? " " : "x" }, userEvent: "input.toggle" })
      this.onToggle()
    })
    return box
  }
  ignoreEvent() {
    return true
  }
}

const bullet = Decoration.replace({ widget: new BulletWidget() })
const hr = Decoration.replace({ widget: new HrWidget() })
const hidden = Decoration.replace({})
const marks: Partial<Record<PreviewRange["kind"], Decoration>> = {
  heading1: Decoration.mark({ class: "cm-lp-h1" }),
  heading2: Decoration.mark({ class: "cm-lp-h2" }),
  heading3: Decoration.mark({ class: "cm-lp-h3" }),
  heading4: Decoration.mark({ class: "cm-lp-h4" }),
  heading5: Decoration.mark({ class: "cm-lp-h5" }),
  heading6: Decoration.mark({ class: "cm-lp-h6" }),
  strong: Decoration.mark({ class: "cm-lp-strong" }),
  em: Decoration.mark({ class: "cm-lp-em" }),
  strike: Decoration.mark({ class: "cm-lp-strike" }),
  code: Decoration.mark({ class: "cm-lp-code" }),
  tag: Decoration.mark({ class: "cm-lp-tag" }),
}
const quoteLine = Decoration.line({ class: "cm-lp-quote" })
const doneLine = Decoration.line({ class: "cm-lp-task-done" })

function buildDecorations(view: EditorView, options: LivePreviewOptions): DecorationSet {
  const { state } = view
  const visible = view.visibleRanges
  if (!visible.length) return Decoration.none
  const ranges = previewRanges(state, visible[0].from, visible[visible.length - 1].to)
  const codeLines = new Set(ranges.filter((r) => r.kind === "codeblock").map((r) => r.from))
  const out: Range<Decoration>[] = []
  const sameLine = (r: PreviewRange) => !state.sliceDoc(r.from, r.to).includes("\n")

  for (const r of ranges) {
    switch (r.kind) {
      case "hide":
        if (sameLine(r)) out.push(hidden.range(r.from, r.to))
        break
      case "bullet":
        out.push(bullet.range(r.from, r.to))
        break
      case "hr":
        if (sameLine(r)) out.push(hr.range(r.from, r.to))
        break
      case "task":
        out.push(Decoration.replace({ widget: new CheckboxWidget(!!r.data?.checked, options.onToggleTask) }).range(r.from, r.to))
        if (r.data?.checked) out.push(doneLine.range(state.doc.lineAt(r.from).from))
        break
      case "link":
        out.push(Decoration.mark({ class: "cm-lp-link", attributes: { "data-href": r.data?.href ?? "", title: "⌘/Ctrl-click to open" } }).range(r.from, r.to))
        break
      case "wikilink":
        out.push(Decoration.mark({ class: "cm-lp-wikilink", attributes: { "data-wikilink": r.data?.target ?? "" } }).range(r.from, r.to))
        break
      case "quote":
        out.push(quoteLine.range(r.from))
        break
      case "codeblock": {
        const line = state.doc.lineAt(r.from)
        const cls = ["cm-lp-codeblock"]
        if (line.number === 1 || !codeLines.has(state.doc.line(line.number - 1).from)) cls.push("cm-lp-codeblock-start")
        if (line.number === state.doc.lines || !codeLines.has(line.to + 1)) cls.push("cm-lp-codeblock-end")
        out.push(Decoration.line({ class: cls.join(" ") }).range(r.from))
        break
      }
      default: {
        const mark = marks[r.kind]
        if (mark && r.to > r.from) out.push(mark.range(r.from, r.to))
      }
    }
  }
  return Decoration.set(out, true)
}

/** Only http(s) and mail links open; anything else (e.g. `javascript:`) is ignored. */
const openable = /^(https?:|mailto:)/i

function livePreview(options: LivePreviewOptions) {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, options)
      }
      update(u: ViewUpdate) {
        if (
          u.docChanged ||
          u.viewportChanged ||
          u.selectionSet ||
          u.startState.field(focusState) !== u.state.field(focusState) ||
          syntaxTree(u.startState) !== syntaxTree(u.state)
        )
          this.decorations = buildDecorations(u.view, options)
      }
    },
    {
      decorations: (p) => p.decorations,
      eventHandlers: {
        mousedown(e) {
          if (e.button !== 0 || !(e.target instanceof Element)) return false
          const wiki = e.target.closest<HTMLElement>("[data-wikilink]")
          if (wiki && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            e.preventDefault()
            options.onWikilink(wiki.dataset.wikilink ?? "")
            return true
          }
          const link = e.target.closest<HTMLElement>(".cm-lp-link[data-href]")
          if (link && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            const href = link.dataset.href ?? ""
            if (openable.test(href)) window.open(href, "_blank", "noopener,noreferrer")
            return true
          }
          return false
        },
      },
    },
  )
  return [plugin, frontmatterField]
}

// ---- Frontmatter -----------------------------------------------------------------------------

/** `key: value` pairs from simple YAML; indented and `- ` lines join the value above them. */
function properties(yaml: string): [string, string][] {
  const out: [string, string][] = []
  for (const line of yaml.split(/\r?\n/)) {
    const pair = /^([^\s:#][^:]*):(?:\s+(.*))?$/.exec(line)
    if (pair) out.push([pair[1].trim(), (pair[2] ?? "").trim()])
    else if (out.length && /^\s+\S|^-\s/.test(line)) {
      const last = out[out.length - 1]
      const item = line.trim().replace(/^-\s*/, "")
      last[1] = last[1] ? `${last[1]}, ${item}` : item
    }
  }
  return out
}

/** The frontmatter, shown read-only. Clicking it puts the cursor on the first YAML line. */
class PropertiesWidget extends WidgetType {
  constructor(readonly yaml: string) {
    super()
  }
  eq(other: PropertiesWidget) {
    return other.yaml === this.yaml
  }
  toDOM(view: EditorView) {
    const box = document.createElement("div")
    box.className = "cm-lp-properties"
    const title = document.createElement("div")
    title.className = "cm-lp-properties-title"
    title.textContent = "Properties"
    const list = document.createElement("dl")
    for (const [key, value] of properties(this.yaml)) {
      const dt = document.createElement("dt")
      dt.textContent = key
      const dd = document.createElement("dd")
      dd.textContent = value
      list.append(dt, dd)
    }
    box.append(title, list)
    box.addEventListener("mousedown", (e) => {
      e.preventDefault()
      const line = view.state.doc.lines > 1 ? view.state.doc.line(2) : view.state.doc.line(1)
      view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true })
      view.focus()
    })
    return box
  }
  ignoreEvent() {
    return true
  }
}

function frontmatterDecorations(state: EditorState): DecorationSet {
  const doc = state.doc
  const fm = frontmatterRange(doc.sliceString(0, Math.min(doc.length, 64 * 1024)))
  if (!fm) return Decoration.none
  const focused = state.field(focusState, false) ?? true
  if (focused && state.selection.ranges.some((r) => r.from <= fm.to)) return Decoration.none
  const first = doc.line(1)
  const last = doc.lineAt(fm.to)
  const yaml = first.number < last.number ? doc.sliceString(first.to + 1, last.from) : ""
  return Decoration.set(Decoration.replace({ widget: new PropertiesWidget(yaml), block: true }).range(fm.from, fm.to))
}

/** Block widgets must come from state, not a view plugin, so the frontmatter has its own field. */
const frontmatterField = StateField.define<DecorationSet>({
  create: frontmatterDecorations,
  update(value, tr) {
    const focusChanged = tr.startState.field(focusState, false) !== tr.state.field(focusState, false)
    return tr.docChanged || tr.selection || focusChanged ? frontmatterDecorations(tr.state) : value
  },
  provide: (f) => EditorView.decorations.from(f),
})
