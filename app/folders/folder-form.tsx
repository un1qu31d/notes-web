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
                itemToStringLabel={labelOf}
                autoHighlight
              >
                <ComboboxInput id="parent" placeholder="Search folders" />
                <ComboboxContent>
                  <ComboboxEmpty>No folder matches</ComboboxEmpty>
                  <ComboboxList>
                    {(path: string) => (
                      <ComboboxItem key={path} value={path}>
                        {labelOf(path)}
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
