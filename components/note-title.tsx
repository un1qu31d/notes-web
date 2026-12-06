"use client"

import { useId, useRef, useState } from "react"
import { saveNote } from "@/app/notes/actions"
import { renameNote } from "@/lib/rename"

type Autosave = {
  flush(): Promise<void>
  getUpdatedAt(): string | undefined
  setUpdatedAt(updatedAt: string): void
  pause(reason: "conflict" | "gone", message: string): void
}

/** The note's title, edited in place: Enter or blur renames, Esc puts the old title back. */
export function NoteTitle({ id, title, autosave }: { id: number; title: string; autosave: Autosave }) {
  const [value, setValue] = useState(title)
  const [shown, setShown] = useState(title) // the title the server holds, as far as this page knows
  const [error, setError] = useState<string>()
  const errorId = useId()
  const reverting = useRef(false)
  const saving = useRef(false)

  if (title !== shown) {
    // A refresh brought another title (renamed here or elsewhere).
    setShown(title)
    setValue(title)
    setError(undefined)
  }

  async function commit() {
    if (reverting.current) {
      reverting.current = false
      return
    }
    const next = value.trim()
    if (saving.current) return
    if (next === "" || next === shown) {
      setValue(shown)
      setError(undefined)
      return
    }
    saving.current = true
    setError(undefined)
    try {
      const r = await renameNote(
        {
          flush: autosave.flush,
          getUpdatedAt: autosave.getUpdatedAt,
          save: (t, expected) => saveNote(id, { title: t }, expected),
          setUpdatedAt: autosave.setUpdatedAt,
          pause: autosave.pause,
        },
        next,
      )
      if (r.ok) {
        setShown(r.title)
        setValue(r.title)
      } else {
        setError(r.message)
      }
    } finally {
      saving.current = false
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        value={value}
        aria-label="Title"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => {
          setValue(e.target.value)
          setError(undefined)
        }}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
          else if (e.key === "Escape") {
            reverting.current = true
            setValue(shown)
            setError(undefined)
            e.currentTarget.blur()
          }
        }}
        className="w-full rounded-sm bg-transparent text-2xl font-semibold tracking-tight outline-hidden hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring aria-invalid:ring-2 aria-invalid:ring-destructive"
      />
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
