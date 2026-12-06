import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"
import { getFolders } from "@/lib/folders"

/** The right column when no note is open. */
export default function FolderPage({ params }: PageProps<"/folders/[id]">) {
  return (
    <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
      <Suspense fallback={null}>
        <NothingOpen params={params} />
      </Suspense>
    </div>
  )
}

async function NothingOpen({ params }: Pick<PageProps<"/folders/[id]">, "params">) {
  await connection()
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()

  // The per-request folder list already has each folder's note count; the list column reports failures.
  const folders = await getFolders().catch(() => null)
  const folder = folders?.find((f) => f.id === id)
  if (folders && !folder) notFound()
  return <p>{folder?.noteCount === 0 ? "No notes yet" : "Select a note"}</p>
}
