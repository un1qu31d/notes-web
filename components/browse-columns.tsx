"use client"

import Link from "next/link"
import { useParams, useSelectedLayoutSegments } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { useMemo, useSyncExternalStore } from "react"
import type { Layout } from "react-resizable-panels"
import { useSaveBeforeNavigate } from "@/components/editor/leave-guard"
import { buttonVariants } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"

const STORAGE_KEY = "notes-columns"
// Nothing to subscribe to: only "server render or hydration" vs "after" matters.
const subscribeNever = () => () => {}

/** The column widths the user last dragged to, if they're stored and look sane. */
function savedLayout(): Layout | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")
    if (typeof value !== "object" || value === null) return undefined
    const { list, note } = value as Record<string, unknown>
    if (typeof list === "number" && typeof note === "number" && list > 0 && note > 0) return { list, note }
  } catch {
    // Unreadable or blocked storage: keep the default widths.
  }
  return undefined
}

function saveLayout(layout: Layout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
  } catch {
    // Storage full or blocked: the widths just won't be remembered.
  }
}

/**
 * The note list and the open note side by side, with a draggable divider whose position is remembered.
 * Below md only one shows at a time: the note when one is open (with a back arrow), else the list.
 */
export function BrowseColumns({ list, children }: { list: React.ReactNode; children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>()
  const noteOpen = useSelectedLayoutSegments()[0] === "notes"
  const saveFirst = useSaveBeforeNavigate()
  // The saved widths only after hydration: the server can't read localStorage, and rendering other
  // widths while hydrating would be a mismatch (which is what useDefaultLayout does).
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false)
  const defaultLayout = useMemo(() => (hydrated ? savedLayout() : undefined), [hydrated])

  return (
    // The group sets height: 100% inline, so the viewport height (minus the phone header) goes here.
    <div className="h-[calc(100svh-3rem)] md:h-svh">
      <ResizablePanelGroup
        orientation="horizontal"
        defaultLayout={defaultLayout}
        // Only the user's own drags: window resizes mustn't overwrite what they chose.
        onLayoutChanged={(layout, meta) => meta.isUserInteraction && saveLayout(meta.requestedLayout ?? layout)}
        // Panels set display and flex-grow inline, so on phones hiding one and letting the other fill
        // the width need !important.
        className="max-md:*:data-panel:grow! max-md:*:data-mobile-hidden:hidden!"
      >
        <ResizablePanel id="list" defaultSize="30" minSize="15rem" maxSize="50" data-mobile-hidden={noteOpen || undefined}>
          {list}
        </ResizablePanel>
        <ResizableHandle className="max-md:hidden" />
        <ResizablePanel id="note" defaultSize="70" minSize="40" data-mobile-hidden={!noteOpen || undefined}>
          {noteOpen && (
            <Link
              href={`/folders/${id}`}
              onNavigate={saveFirst(`/folders/${id}`)}
              className={buttonVariants({ variant: "ghost", size: "sm", className: "m-2 md:hidden" })}
            >
              <ArrowLeftIcon data-icon="inline-start" />
              Notes
            </Link>
          )}
          {children}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
