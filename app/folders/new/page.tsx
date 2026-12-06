import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getFolders } from "@/lib/folders"
import { CreateFolderForm } from "./create-folder-form"

export const metadata: Metadata = {
  title: "Add folder",
}

export default function NewFolderPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16">
      <Suspense fallback={<FormSkeleton />}>
        <FormWithParents />
      </Suspense>
    </div>
  )
}

async function FormWithParents() {
  // Request time, like the side menu: the build never calls the API. getFolders() is cached.
  await connection()
  const folders = await getFolders().catch(() => null)
  if (!folders) return <CreateFolderForm parents={[]} loadFailed />

  const parents = folders
    .filter((folder) => folder.parent !== null)
    .map((folder) => folder.path)
    .sort((a, b) => a.localeCompare(b))
  return <CreateFolderForm parents={parents} />
}

function FormSkeleton() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-4 w-48" />
      </CardHeader>
      <CardContent className="flex flex-col gap-6 py-4">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </CardContent>
    </Card>
  )
}
