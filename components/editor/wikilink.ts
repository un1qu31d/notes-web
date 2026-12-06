import { tags } from "@lezer/highlight"
import type { BlockContext, InlineContext, MarkdownConfig } from "@lezer/markdown"

/**
 * Where a note's frontmatter ends, if it starts with one: a first line of `---` and a later line of
 * `---` (or `...`). `to` is the end of the closing line, before its line break. Unclosed is no frontmatter.
 */
export function frontmatterRange(doc: string): { from: number; to: number } | null {
  const match = /^\uFEFF?---[ \t]*\r?\n(?:[^]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?=\r?\n|$)/.exec(doc)
  return match ? { from: 0, to: match[0].length } : null
}

const tagPattern = new RegExp("^#[\\p{L}\\p{N}_/-]+", "u")
const tagNeedsOne = new RegExp("[^\\p{N}]", "u")
const wikiPattern = /^!?\[\[([^[\]\n]+)\]\]/
const isSpace = (code: number) => code === 32 || code === 9 || code === 10 || code === 13

/**
 * Obsidian syntax for the Markdown parser:
 * - `WikiLink` for `[[target#sub|alias]]` (and `![[…]]` embeds), with `WikiLinkMark` children for
 *   the brackets.
 * - `Tag` for `#tag` (letters, digits, `_`, `-`, `/`, not only digits, after a space or line start).
 * - `Frontmatter` for a leading `---` … `---` block, so its YAML doesn't parse as Markdown
 *   (its closing `---` would otherwise turn the last YAML line into a heading).
 */
export const wikilinks: MarkdownConfig = {
  defineNodes: [
    { name: "WikiLink", style: tags.link },
    { name: "WikiLinkMark", style: tags.processingInstruction },
    { name: "Tag", style: tags.labelName },
    { name: "Frontmatter", block: true, style: tags.meta },
  ],
  parseInline: [
    {
      name: "WikiLink",
      before: "Link",
      parse(cx: InlineContext, next: number, pos: number) {
        if (next !== 91 /* [ */ && next !== 33 /* ! */) return -1
        const match = wikiPattern.exec(cx.slice(pos, cx.end))
        if (!match) return -1
        const end = pos + match[0].length
        const open = next === 33 ? 3 : 2
        return cx.addElement(
          cx.elt("WikiLink", pos, end, [
            cx.elt("WikiLinkMark", pos, pos + open),
            cx.elt("WikiLinkMark", end - 2, end),
          ]),
        )
      },
    },
    {
      name: "Tag",
      parse(cx: InlineContext, next: number, pos: number) {
        if (next !== 35 /* # */ || (pos > cx.offset && !isSpace(cx.char(pos - 1)))) return -1
        const match = tagPattern.exec(cx.slice(pos, cx.end))
        if (!match || !tagNeedsOne.test(match[0].slice(1))) return -1
        return cx.addElement(cx.elt("Tag", pos, pos + match[0].length))
      },
    },
  ],
  parseBlock: [
    {
      name: "Frontmatter",
      before: "HorizontalRule",
      parse(cx: BlockContext) {
        if (cx.lineStart !== 0) return false
        // The parser hands out lines one at a time; read ahead to see whether the block is closed.
        // `input` isn't in @lezer/markdown's public types: if a release drops or renames it, skip
        // frontmatter (it shows as plain text) rather than throw and break every note's parse.
        const input = (cx as unknown as { input?: { length: number; read?(from: number, to: number): string } }).input
        if (typeof input?.read !== "function" || typeof input.length !== "number") return false
        const range = frontmatterRange(input.read(0, Math.min(input.length, 64 * 1024)))
        if (!range) return false
        while (cx.lineStart < range.to && cx.nextLine()) {}
        cx.addElement(cx.elt("Frontmatter", 0, range.to))
        return true
      },
    },
  ],
}
