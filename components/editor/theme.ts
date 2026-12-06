import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { EditorView } from "@codemirror/view"
import { tags } from "@lezer/highlight"

const mono = "var(--font-geist-mono), ui-monospace, monospace"

/** The editor's look, on the app's CSS variables, so it follows the light and dark themes. */
const theme = EditorView.theme({
  "&": {
    "--cm-link": "oklch(0.5 0.16 255)",
    color: "var(--foreground)",
    backgroundColor: "transparent",
    fontSize: "1rem",
  },
  ".dark &": { "--cm-link": "oklch(0.72 0.13 255)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.7", overflow: "visible" },
  ".cm-content": { maxWidth: "70ch", padding: "0 0 4rem", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--foreground)" },

  ".cm-lp-h1": { fontSize: "1.875em", fontWeight: "700", lineHeight: "1.3", letterSpacing: "-0.01em" },
  ".cm-lp-h2": { fontSize: "1.5em", fontWeight: "650", lineHeight: "1.35" },
  ".cm-lp-h3": { fontSize: "1.25em", fontWeight: "600", lineHeight: "1.4" },
  ".cm-lp-h4": { fontSize: "1.1em", fontWeight: "600" },
  ".cm-lp-h5": { fontSize: "1em", fontWeight: "600" },
  ".cm-lp-h6": { fontSize: "0.9em", fontWeight: "600", color: "var(--muted-foreground)" },
  ".cm-lp-strong": { fontWeight: "700" },
  ".cm-lp-em": { fontStyle: "italic" },
  ".cm-lp-strike": { textDecoration: "line-through", color: "var(--muted-foreground)" },
  ".cm-lp-code": {
    fontFamily: mono,
    fontSize: "0.875em",
    backgroundColor: "var(--muted)",
    borderRadius: "0.3em",
    padding: "0.1em 0.3em",
  },
  ".cm-lp-link": { color: "var(--cm-link)", textDecoration: "underline", textUnderlineOffset: "2px" },
  ".cm-lp-wikilink": {
    color: "var(--cm-link)",
    textDecoration: "underline",
    textDecorationStyle: "dotted",
    textUnderlineOffset: "3px",
    cursor: "pointer",
  },
  ".cm-lp-tag": {
    backgroundColor: "var(--secondary)",
    color: "var(--secondary-foreground)",
    borderRadius: "999px",
    padding: "0.05em 0.5em",
    fontSize: "0.85em",
  },
  ".cm-lp-quote": {
    borderLeft: "3px solid var(--border)",
    paddingLeft: "1em !important",
    color: "var(--muted-foreground)",
  },
  ".cm-lp-hr": {
    display: "inline-block",
    width: "100%",
    verticalAlign: "middle",
    borderTop: "1px solid var(--border)",
  },
  ".cm-lp-codeblock": {
    fontFamily: mono,
    fontSize: "0.875em",
    backgroundColor: "var(--muted)",
    padding: "0 1em !important",
  },
  ".cm-lp-codeblock-start": { borderTopLeftRadius: "var(--radius)", borderTopRightRadius: "var(--radius)", paddingTop: "0.4em !important" },
  ".cm-lp-codeblock-end": { borderBottomLeftRadius: "var(--radius)", borderBottomRightRadius: "var(--radius)", paddingBottom: "0.4em !important" },
  ".cm-lp-bullet": { display: "inline-block", minWidth: "0.9em", fontWeight: "700" },
  ".cm-lp-task": {
    margin: "0 0.45em 0 0",
    width: "0.95em",
    height: "0.95em",
    verticalAlign: "-0.1em",
    accentColor: "var(--primary)",
    cursor: "pointer",
  },
  ".cm-lp-task-done": { color: "var(--muted-foreground)", textDecoration: "line-through" },
  ".cm-lp-properties": {
    margin: "0 0 0.75em",
    padding: "0.5em 0.75em",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    fontSize: "0.875em",
    lineHeight: "1.6",
    cursor: "text",
    maxWidth: "70ch",
  },
  ".cm-lp-properties-title": { color: "var(--muted-foreground)", fontWeight: "500", marginBottom: "0.25em" },
  ".cm-lp-properties dl": { display: "grid", gridTemplateColumns: "minmax(6em, max-content) 1fr", gap: "0.1em 1em", margin: "0" },
  ".cm-lp-properties dt": { color: "var(--muted-foreground)" },
  ".cm-lp-properties dd": { margin: "0", overflowWrap: "anywhere" },
})

/** Colours for the raw Markdown, which shows on the lines being edited. */
const highlight = HighlightStyle.define([
  { tag: tags.processingInstruction, color: "var(--muted-foreground)" },
  { tag: tags.heading, fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--cm-link)" },
  { tag: tags.monospace, fontFamily: mono, fontSize: "0.875em" },
  { tag: [tags.meta, tags.quote, tags.contentSeparator], color: "var(--muted-foreground)" },
])

export const editorTheme = [theme, syntaxHighlighting(highlight)]
