"use server"

import { refresh } from "next/cache"
import { redirect } from "next/navigation"
import { foldersCreate, foldersRemove, foldersUpdate, type ErrorResponse } from "@un1qu31d/notes-sdk"

/** What the user chose and typed, so the form keeps it after an error. */
export type FolderFormState = {
  parent: string
  name: string
  error?: string
}

export type DeleteFolderState = { error?: string }

const UNREACHABLE = "Couldn't reach the notes API. Try again."
const UNEXPECTED = "The notes API sent an unexpected response. Check NEXT_PUBLIC_API_URL."

function isErrorResponse(error: unknown): error is ErrorResponse {
  return typeof error === "object" && error !== null && "statusCode" in error && "message" in error
}

// The SDK doesn't throw: a network failure comes back as `error` with no `response`,
// and a non-JSON error body (e.g. a proxy's 502 page) comes back as a string.
function messageFor(
  error: unknown,
  response: Response | undefined,
  byStatus: Partial<Record<number, string>> = {},
): string {
  if (!response) return UNREACHABLE
  if (!isErrorResponse(error)) return `The notes API returned an error (${response.status}). Try again.`
  const override = byStatus[error.statusCode]
  if (override) return override
  if (error.statusCode === 400 && error.issues?.length) {
    return error.issues.map((issue) => issue.message).join(". ")
  }
  return error.message
}

/** Reads parent + name from the form; returns an error message instead when the name is unusable. */
function readFolderForm(formData: FormData): FolderFormState {
  // The parent comes from a list of existing folders; "" is the vault root.
  const parent = String(formData.get("parent") ?? "")
  const name = String(formData.get("name") ?? "").trim()
  if (!name) return { parent, name, error: "Enter a name" }
  // A slash would sneak a typed (possibly misspelled) parent back in: parents come from the list only.
  if (name.includes("/") || name.includes("\\")) {
    return { parent, name, error: "A name can't contain / or \\. Pick the parent from the list instead." }
  }
  return { parent, name }
}

/**
 * Goes home with a notice. refresh() makes the client re-render the layout too, so the side menu
 * re-fetches folders; a redirect alone only re-renders the page. redirect() throws: call outside try/catch.
 */
function done(notice: "created" | "updated" | "deleted", path: string): never {
  refresh()
  redirect(`/?${notice}=${encodeURIComponent(path)}`)
}

const EXISTS = { 409: "A folder with that name already exists there" }

export async function createFolder(_prev: FolderFormState, formData: FormData): Promise<FolderFormState> {
  const form = readFolderForm(formData)
  if (form.error) return form
  const fail = (error: string): FolderFormState => ({ ...form, error })
  const path = form.parent ? `${form.parent}/${form.name}` : form.name

  let created: string
  try {
    const { data, error, response } = await foldersCreate({ body: { path } })
    if (error !== undefined) return fail(messageFor(error, response, EXISTS))
    // A wrong URL can still answer 2xx (e.g. a redirect that turns the POST into a GET),
    // so only a body that looks like a Folder counts as created.
    if (typeof data?.path !== "string") return fail(UNEXPECTED)
    created = data.path
  } catch {
    return fail(UNREACHABLE)
  }
  done("created", created)
}

/** Renames and/or moves folder `id`; bind the id: `updateFolder.bind(null, id)`. */
export async function updateFolder(
  id: number,
  _prev: FolderFormState,
  formData: FormData,
): Promise<FolderFormState> {
  const form = readFolderForm(formData)
  if (form.error) return form
  const fail = (error: string): FolderFormState => ({ ...form, error })

  let updated: string
  try {
    const { data, error, response } = await foldersUpdate({
      path: { id },
      body: { name: form.name, parent: form.parent },
    })
    if (error !== undefined) {
      return fail(
        messageFor(error, response, { ...EXISTS, 404: "This folder no longer exists. It may have been deleted." }),
      )
    }
    if (typeof data?.path !== "string") return fail(UNEXPECTED)
    updated = data.path
  } catch {
    return fail(UNREACHABLE)
  }
  done("updated", updated)
}

/**
 * Deletes folder `id`. `recursive` also deletes its subfolders and notes; the dialog only passes it
 * after showing what will go. Bind both: `deleteFolder.bind(null, id, path, recursive)`.
 */
export async function deleteFolder(
  id: number,
  path: string,
  recursive: boolean,
): Promise<DeleteFolderState> {
  try {
    const { error, response } = await foldersRemove({
      path: { id },
      query: recursive ? { recursive: "true" } : undefined,
    })
    // 404: already gone, which is what the user wanted.
    if (error !== undefined && response?.status !== 404) {
      return {
        error: messageFor(error, response, {
          409: "Something was added to this folder since the page loaded. Reload and try again.",
        }),
      }
    }
  } catch {
    return { error: UNREACHABLE }
  }
  done("deleted", path)
}
