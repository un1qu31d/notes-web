"use client"

import Link from "next/link"
import { useActionState } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { createFolder, type CreateFolderState } from "./actions"

const initialState: CreateFolderState = { path: "" }

export function CreateFolderForm() {
  const [state, formAction, pending] = useActionState(createFolder, initialState)

  return (
    <Card>
      <form action={formAction}>
        <CardHeader>
          <CardTitle>Add folder</CardTitle>
          <CardDescription>Missing parent folders are created too.</CardDescription>
        </CardHeader>
        <CardContent className="py-4">
          <Field data-invalid={state.error ? true : undefined}>
            <FieldLabel htmlFor="path">Path</FieldLabel>
            <Input
              id="path"
              name="path"
              required
              autoFocus
              autoComplete="off"
              placeholder="Projects/2026"
              defaultValue={state.path}
              aria-invalid={state.error ? true : undefined}
              aria-describedby="path-hint"
            />
            <FieldDescription id="path-hint">Use / for subfolders, e.g. Projects/2026</FieldDescription>
            <FieldError>{state.error}</FieldError>
          </Field>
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
