import { CheckIcon, CircleAlertIcon, Loader2Icon, RefreshCwIcon } from "lucide-react"
import { cn } from "cn"
import type { AutosaveStatus } from "@/lib/autosave"
import { conflictKind } from "@/lib/conflict"

/** The autosave marker in the note header: "Saving…", "Saved", "Couldn't save — retrying", or why saving paused. */
export function NoteStatus({ status }: { status: AutosaveStatus }) {
  // A note changed or deleted elsewhere is shown by the bar above the note instead.
  if (conflictKind(status)) return null
  let icon: React.ReactNode
  let text: string
  switch (status.state) {
    case "saved":
      icon = <CheckIcon />
      text = "Saved"
      break
    case "pending":
    case "saving":
      icon = <Loader2Icon className="animate-spin" />
      text = "Saving…"
      break
    case "retrying":
      icon = <RefreshCwIcon />
      text = "Couldn't save — retrying"
      break
    case "paused":
      icon = <CircleAlertIcon />
      text = status.message
      break
  }
  const problem = status.state === "retrying" || status.state === "paused"
  return (
    <span
      role="status"
      aria-live="polite"
      data-state={status.state}
      className={cn(
        "flex min-w-0 items-center gap-1 [&_svg]:size-3.5 [&_svg]:shrink-0",
        problem && "text-destructive",
      )}
    >
      {icon}
      <span className="break-words">{text}</span>
    </span>
  )
}
