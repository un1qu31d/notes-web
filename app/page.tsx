import Link from "next/link"
import { Suspense } from "react"
import { CircleCheckIcon, FolderPlusIcon } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-16">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
        <Link href="/folders/new" className={buttonVariants()}>
          <FolderPlusIcon data-icon="inline-start" />
          Add folder
        </Link>
      </div>
      {/* searchParams are request-time data: with cacheComponents they must be read inside Suspense. */}
      <Suspense fallback={null}>
        <CreatedNotice searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function CreatedNotice({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { created } = await searchParams
  if (typeof created !== "string" || !created) return null

  return (
    <Alert>
      <CircleCheckIcon />
      <AlertDescription>
        <span>
          Folder <strong className="font-medium text-foreground">{created}</strong> created
        </span>
      </AlertDescription>
    </Alert>
  )
}
