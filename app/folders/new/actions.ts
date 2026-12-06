"use server"

import { updateTag } from "next/cache"
import { redirect } from "next/navigation"
import { foldersCreate, type ErrorResponse } from "@un1qu31d/notes-sdk"
import { FOLDERS_TAG } from "@/lib/folders"

export type CreateFolderState = {
  /** What the user chose and typed, so the form keeps it after an error. */
  parent: string
  name: string
  error?: string
}

const UNREACHABLE = "Couldn't reach the notes API. Try again."

function isErrorResponse(error: unknown): error is ErrorResponse {
  return typeof error === "object" && error !== null && "statusCode" in error && "message" in error
}

// The SDK doesn't throw: a network failure comes back as `error` with no `response`,
// and a non-JSON error body (e.g. a proxy's 502 page) comes back as a string.
function messageFor(error: unknown, response: Response | undefined): string {
  if (!response) return UNREACHABLE
  if (!isErrorResponse(error)) return `The notes API returned an error (${response.status}). Try again.`
  if (error.statusCode === 409) return "A folder with that name already exists there"
  if (error.statusCode === 400 && error.issues?.length) {
    return error.issues.map((issue) => issue.message).join(". ")
  }
  return error.message
}

export async function createFolder(
  _prev: CreateFolderState,
  formData: FormData,
): Promise<CreateFolderState> {
  // The parent comes from a list of existing folders; "" is the vault root.
  const parent = String(formData.get("parent") ?? "")
  const name = String(formData.get("name") ?? "").trim()
  const fail = (error: string): CreateFolderState => ({ parent, name, error })

  if (!name) return fail("Enter a name")
  // A slash would sneak a typed (possibly misspelled) parent back in: parents come from the list only.
  if (name.includes("/") || name.includes("\\")) return fail("A name can't contain / or \\. Pick the parent from the list instead.")
  const path = parent ? `${parent}/${name}` : name

  let created: string
  try {
    const { data, error, response } = await foldersCreate({ body: { path } })
    if (error !== undefined) return fail(messageFor(error, response))
    // A wrong URL can still answer 2xx (e.g. a redirect that turns the POST into a GET),
    // so only a body that looks like a Folder counts as created.
    if (typeof data?.path !== "string") {
      return fail("The notes API sent an unexpected response. Check NEXT_PUBLIC_API_URL.")
    }
    created = data.path
  } catch {
    return fail(UNREACHABLE)
  }

  // Show the new folder in the side menu right away.
  updateTag(FOLDERS_TAG)
  // redirect() throws to navigate, so it stays outside the try/catch.
  redirect(`/?created=${encodeURIComponent(created)}`)
}
