"use server"

import { redirect } from "next/navigation"
import { foldersCreate, type ErrorResponse } from "@un1qu31d/notes-sdk"
import "@/lib/notes-client"

export type CreateFolderState = {
  /** What the user typed, so the form keeps it after an error. */
  path: string
  error?: string
}

function messageFor(error: ErrorResponse): string {
  if (error.statusCode === 409) return "A folder already exists at that path"
  if (error.statusCode === 400 && error.issues?.length) {
    return error.issues.map((issue) => issue.message).join(". ")
  }
  return error.message
}

export async function createFolder(
  _prev: CreateFolderState,
  formData: FormData,
): Promise<CreateFolderState> {
  const path = String(formData.get("path") ?? "")

  let created: string
  try {
    const { data, error } = await foldersCreate({ body: { path } })
    if (error || !data) {
      return { path, error: error ? messageFor(error) : "Something went wrong. Try again." }
    }
    created = data.path
  } catch {
    return { path, error: "Couldn't reach the notes API. Try again." }
  }

  // redirect() throws to navigate, so it stays outside the try/catch.
  redirect(`/?created=${encodeURIComponent(created)}`)
}
