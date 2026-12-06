"use client"

import { useRouter } from "next/navigation"

/** The open note's unsaved-edit state, as registered by `useAutosave`. */
type PendingSave = { readonly dirty: boolean; flush(): Promise<void> }

let current: PendingSave | null = null

/** Make `save` the one flushed before in-app navigation; returns the unregister function. */
export function registerPendingSave(save: PendingSave): () => void {
  current = save
  return () => {
    if (current === save) current = null
  }
}

/**
 * Save the open note's pending edit, if any. True when it's fine to leave: nothing is unsaved, or the
 * save failed and the user chose to leave anyway.
 */
export async function settleBeforeLeaving(): Promise<boolean> {
  const save = current
  if (!save?.dirty) return true
  await save.flush()
  return !save.dirty || window.confirm("Your latest changes haven't been saved yet. Leave anyway?")
}

/**
 * A `<Link onNavigate>` handler that saves the open note's pending edit before navigating to `href`.
 * With nothing pending, the link navigates as usual.
 */
export function useSaveBeforeNavigate() {
  const router = useRouter()
  return (href: string) => (e: { preventDefault(): void }) => {
    if (!current?.dirty) return
    e.preventDefault()
    void settleBeforeLeaving().then((ok) => ok && router.push(href))
  }
}
