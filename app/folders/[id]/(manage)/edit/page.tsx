import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"
import { getFolders } from "@/lib/folders"
import { parentOptions } from "@/lib/folder-tree"
import { updateFolder } from "../../../actions"
import { FolderForm, FolderFormSkeleton } from "../../../folder-form"

export const metadata: Metadata = {
  title: "Edit folder",
}

export default function EditFolderPage({ params }: PageProps<"/folders/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16">
      <Suspense fallback={<FolderFormSkeleton />}>
        <EditFolderForm params={params} />
      </Suspense>
    </div>
  )
}

async function EditFolderForm({ params }: Pick<PageProps<"/folders/[id]/edit">, "params">) {
  await connection()
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()

  // The cached list already holds every folder, so there is no separate fetch by id.
  const folders = await getFolders().catch(() => null)
  if (!folders) {
    return <p className="text-center text-sm text-muted-foreground">Couldn&apos;t load this folder. Try again.</p>
  }
  const folder = folders.find((f) => f.id === id)
  // The vault root (parent null) can't be renamed or moved.
  if (!folder || folder.parent === null) notFound()

  return (
    <FolderForm
      // Remount when switching between folders' edit pages, so the fields reset.
      key={folder.id}
      action={updateFolder.bind(null, folder.id)}
      initial={{ parent: folder.parent, name: folder.name }}
      parents={parentOptions(folders, folder.path)}
      title="Edit folder"
      description={`Rename or move “${folder.path}”. Its subfolders and notes move with it.`}
      submitLabel="Save"
    />
  )
}
