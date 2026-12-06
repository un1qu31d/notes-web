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
import { createFolder, type CreateFolderState } from "./actions"

const ROOT = ""
const labelOf = (path: string) => (path === ROOT ? "Vault root" : path)

/** `parents` are existing folder paths (without the root); `loadFailed` keeps the form usable at the root. */
export function CreateFolderForm({ parents, loadFailed = false }: { parents: string[]; loadFailed?: boolean }) {
  const [state, formAction, pending] = useActionState(createFolder, { parent: ROOT, name: "" } satisfies CreateFolderState)
  // Controlled, so React's form reset after an action doesn't clear the choice.
  const [parent, setParent] = useState(state.parent)
  const items = [ROOT, ...parents]

  return (
    <Card>
      <form action={formAction}>
        <CardHeader>
          <CardTitle>Add folder</CardTitle>
          <CardDescription>Pick where it goes, then name it.</CardDescription>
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
            Create folder
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
