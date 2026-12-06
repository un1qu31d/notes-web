"use client"

import { useMemo, useState } from "react"
import { ChevronRightIcon } from "lucide-react"
import { cn } from "cn"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"

const ROOT = ""
const labelOf = (path: string) => (path === ROOT ? "Vault root" : path)
const nameOf = (path: string) => (path === ROOT ? "Vault root" : path.slice(path.lastIndexOf("/") + 1))
const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ROOT)
const depthOf = (path: string) => (path === ROOT ? 0 : path.split("/").length - 1)

/** Words of the query, so "proj 26" or "2026/q" match "Projects/2026/Q1". */
const wordsOf = (query: string) => query.toLowerCase().split(/[\s/]+/).filter(Boolean)

/** Every word appears in the label, in any order. */
function matches(path: string, query: string): boolean {
  const label = labelOf(path).toLowerCase()
  return wordsOf(query).every((word) => label.includes(word))
}

/** Every folder above `path`, nearest last (the root excluded). */
function ancestorsOf(path: string): string[] {
  const out: string[] = []
  for (let p = parentOf(path); p !== ROOT; p = parentOf(p)) out.unshift(p)
  return out
}

type ParentPickerProps = {
  id: string
  name: string
  /** Folder paths it can go into, without the root. */
  parents: string[]
  value: string
  onChange: (path: string) => void
}

/**
 * Pick a parent folder. Browsing shows a tree whose folders expand with ▸ (or → / ←);
 * typing switches to a flat list of matching paths, matches in bold.
 */
export function ParentPicker({ id, name, parents, value, onChange }: ParentPickerProps) {
  const childrenOf = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const path of parents) {
      const parent = parentOf(path)
      // A folder whose parent isn't offered (can't happen today) still shows, at the top level.
      const key = parent === ROOT || parents.includes(parent) ? parent : ROOT
      map.set(key, [...(map.get(key) ?? []), path])
    }
    for (const list of map.values()) list.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    return map
  }, [parents])

  // Start with the chosen folder visible.
  const [expanded, setExpanded] = useState(() => new Set(ancestorsOf(value)))
  const [query, setQuery] = useState(labelOf(value))
  const [highlighted, setHighlighted] = useState<string | undefined>()
  // While the box still shows the chosen folder, browse the tree; once the user types, search.
  const searching = query !== labelOf(value)

  const visible = useMemo(() => {
    const rows = [ROOT]
    const walk = (parent: string) => {
      for (const path of childrenOf.get(parent) ?? []) {
        rows.push(path)
        if (expanded.has(path)) walk(path)
      }
    }
    walk(ROOT)
    return rows
  }, [childrenOf, expanded])

  const hasChildren = (path: string) => path !== ROOT && (childrenOf.get(path)?.length ?? 0) > 0
  const setOpen = (path: string, open: boolean) =>
    setExpanded((current) => {
      if (current.has(path) === open) return current
      const next = new Set(current)
      if (open) next.add(path)
      else next.delete(path)
      return next
    })

  return (
    <Combobox
      items={searching ? [ROOT, ...parents] : visible}
      name={name}
      value={value}
      onValueChange={(next) => onChange(next ?? ROOT)}
      inputValue={query}
      onInputValueChange={setQuery}
      onItemHighlighted={setHighlighted}
      itemToStringLabel={labelOf}
      filter={(path: string, q: string) => !searching || matches(path, q)}
      autoHighlight
    >
      <ComboboxInput
        id={id}
        placeholder="Type to search folders"
        // While it shows the chosen folder's name, select it, so typing starts a new search
        // instead of appending. Mid-search, a click just places the caret.
        onFocus={(event) => {
          const input = event.currentTarget
          requestAnimationFrame(() => input.select())
        }}
        onClick={(event) => {
          if (!searching) event.currentTarget.select()
        }}
        // Leaving mid-search keeps the chosen folder, so show its name again.
        onBlur={() => setQuery(labelOf(value))}
        // → / ← expand and collapse the highlighted folder while browsing the tree.
        onKeyDown={(event) => {
          if (searching || !highlighted || !hasChildren(highlighted)) return
          const open = expanded.has(highlighted)
          if (event.key === "ArrowRight" && !open) setOpen(highlighted, true)
          else if (event.key === "ArrowLeft" && open) setOpen(highlighted, false)
          else return
          event.preventDefault()
        }}
      />
      <ComboboxContent>
        <ComboboxEmpty>No folder matches</ComboboxEmpty>
        <ComboboxList>
          {(path: string) => (
            <ComboboxItem key={path} value={path} title={labelOf(path)}>
              {searching ? (
                <span className="truncate">
                  <Highlighted label={labelOf(path)} query={query} />
                </span>
              ) : (
                <span className="flex min-w-0 items-center gap-1" style={{ paddingInlineStart: `${depthOf(path) * 16}px` }}>
                  {hasChildren(path) ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={`${expanded.has(path) ? "Collapse" : "Expand"} ${labelOf(path)}`}
                      aria-expanded={expanded.has(path)}
                      className="-my-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                      // Keep focus in the search box and don't pick the folder: only toggle it.
                      onPointerDown={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                      }}
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        setOpen(path, !expanded.has(path))
                      }}
                    >
                      <ChevronRightIcon className={cn("size-3.5 transition-transform", expanded.has(path) && "rotate-90")} />
                    </button>
                  ) : (
                    <span className="size-5 shrink-0" />
                  )}
                  <span className="truncate">{nameOf(path)}</span>
                </span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

/** The label with the query's words in bold, as an autocomplete hint. */
function Highlighted({ label, query }: { label: string; query: string }) {
  const words = wordsOf(query)
  if (!words.length) return label
  const bold = new Array<boolean>(label.length).fill(false)
  const lower = label.toLowerCase()
  for (const word of words) {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + 1)) {
      bold.fill(true, at, at + word.length)
    }
  }
  const parts: { text: string; bold: boolean }[] = []
  for (let i = 0; i < label.length; i++) {
    const last = parts.at(-1)
    if (last && last.bold === bold[i]) last.text += label[i]
    else parts.push({ text: label[i], bold: bold[i] })
  }
  return parts.map((part, i) =>
    part.bold ? (
      <strong key={i} className="font-semibold text-foreground">
        {part.text}
      </strong>
    ) : (
      <span key={i} className="text-muted-foreground">
        {part.text}
      </span>
    ),
  )
}
