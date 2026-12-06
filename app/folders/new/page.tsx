import type { Metadata } from "next"
import { CreateFolderForm } from "./create-folder-form"

export const metadata: Metadata = {
  title: "Add folder",
}

export default function NewFolderPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16">
      <CreateFolderForm />
    </main>
  )
}
