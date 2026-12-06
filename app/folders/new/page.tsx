import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"
import { getFolders } from "@/lib/folders"
import { parentOptions } from "@/lib/folder-tree"
import { createFolder } from "../actions"
import { FolderForm, FolderFormSkeleton } from "../folder-form"

export const metadata: Metadata = {
  title: "Add folder",
}

export default function NewFolderPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16">
      <Suspense fallback={<FolderFormSkeleton />}>
        <NewFolderForm />
      </Suspense>
    </div>
  )
}

async function NewFolderForm() {
  // Request time, like the side menu: the build never calls the API. getFolders() is cached.
  await connection()
  const folders = await getFolders().catch(() => null)

  return (
    <FolderForm
      action={createFolder}
      initial={{ parent: "", name: "" }}
      parents={folders ? parentOptions(folders) : []}
      loadFailed={!folders}
      title="Add folder"
      description="Pick where it goes, then name it."
      submitLabel="Create folder"
    />
  )
}
