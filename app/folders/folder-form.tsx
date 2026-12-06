"use client"

import Link from "next/link"
import { useActionState, useState } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { FolderFormState } from "./actions"

const ROOT = ""
const labelOf = (path: string) => (path === ROOT ? "Vault root" : path)

/** Words of the query, so "proj 26" or "2026/q" match "Projects/2026/Q1". */
const wordsOf = (query: string) => query.toLowerCase().split(/[\s/]+/).filter(Boolean)

/** Every word appears in the label, in any order. */
function matches(path: string, query: string): boolean {
  const label = labelOf(path).toLowerCase()
  return wordsOf(query).every((word) => label.includes(word))
}

/** The label with the query's words in bold, as an autocomplete hint. */
function Highlighted({ path, query }: { path: string; query: string }) {
  const label = labelOf(path)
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

type FolderFormProps = {
  action: (prev: FolderFormState, formData: FormData) => Promise<FolderFormState>
  /** Starting parent and name: empty to add, the folder's own values to edit. */
  initial: FolderFormState
  /** Folders it can go into (paths, without the root). */
  parents: string[]
  /** Folders couldn't be loaded, so only the vault root is offered. */
  loadFailed?: boolean
  title: string
  description: string
  submitLabel: string
}

/** Parent folder + name, shared by Add folder and Edit folder. */
export function FolderForm({ action, initial, parents, loadFailed = false, title, description, submitLabel }: FolderFormProps) {
  const [state, formAction, pending] = useActionState(action, initial)
  // Controlled, so React's form reset after an action doesn't clear the choice.
  const [parent, setParent] = useState(initial.parent)
  // What's typed in the parent box; while it still shows the chosen folder, the whole list shows.
  const [query, setQuery] = useState(labelOf(initial.parent))
  const searching = query !== labelOf(parent)
  const items = [ROOT, ...parents]

  return (
    <Card>
      <form action={formAction}>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="py-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="parent">Parent folder</FieldLabel>
              <Combobox
                items={items}
                name="parent"
                value={parent}
                onValueChange={(value) => setParent(value ?? ROOT)}
                inputValue={query}
                onInputValueChange={setQuery}
                itemToStringLabel={labelOf}
                filter={(path: string, q: string) => !searching || matches(path, q)}
                autoHighlight
              >
                <ComboboxInput
                  id="parent"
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
                  onBlur={() => setQuery(labelOf(parent))}
                />
                <ComboboxContent>
                  <ComboboxEmpty>No folder matches</ComboboxEmpty>
                  <ComboboxList>
                    {(path: string) => (
                      <ComboboxItem key={path} value={path}>
                        <span className="truncate">
                          {searching ? <Highlighted path={path} query={query} /> : labelOf(path)}
                        </span>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              {loadFailed && (
                <FieldDescription>Couldn&apos;t load folders, so only the vault root is available.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={state.error ? true : undefined}>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input
                id="name"
                name="name"
                required
                autoComplete="off"
                placeholder="2026"
                defaultValue={state.name}
                aria-invalid={state.error ? true : undefined}
              />
              <FieldError>{state.error}</FieldError>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
          <Button type="submit" disabled={pending}>
            {pending && <Spinner />}
            {submitLabel}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}

export function FolderFormSkeleton() {
  return (
    <Card>
      <CardHeader>
        <div className="h-5 w-28 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-48 animate-pulse rounded-md bg-muted" />
      </CardHeader>
      <CardContent className="flex flex-col gap-6 py-4">
        <div className="h-8 w-full animate-pulse rounded-md bg-muted" />
        <div className="h-8 w-full animate-pulse rounded-md bg-muted" />
      </CardContent>
    </Card>
  )
}
