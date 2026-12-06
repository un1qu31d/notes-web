"use client"

import { useTransition } from "react"
import { PlusIcon } from "lucide-react"
import { settleBeforeLeaving } from "@/components/editor/leave-guard"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { createNote } from "@/app/notes/actions"
import { UNREACHABLE } from "@/lib/api-errors"
import { isRedirect } from "@/lib/redirect"

/** Creates an "Untitled" note in the folder and opens it: the "+" in the list header, or a labelled button. */
export function NewNoteButton({ folderId, label }: { folderId: number; label?: string }) {
  const [pending, startTransition] = useTransition()

  function create() {
    startTransition(async () => {
      // The open note's pending edit is saved before leaving it.
      if (!(await settleBeforeLeaving())) return
      // On success the action redirects: the browser navigates, and the call rejects with the redirect.
      const r = await createNote(folderId).catch((e) => (isRedirect(e) ? undefined : { error: UNREACHABLE }))
      if (r?.error) toast.add({ title: r.error, type: "error" })
    })
  }

  return (
    <Button
      variant={label ? "outline" : "ghost"}
      size={label ? "default" : "icon"}
      disabled={pending}
      onClick={create}
      className={label ? undefined : "shrink-0"}
    >
      {pending ? <Spinner /> : <PlusIcon />}
      {label ?? <span className="sr-only">New note</span>}
    </Button>
  )
}
