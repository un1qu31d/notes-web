import { Suspense } from "react"
import { BrowseColumns } from "@/components/browse-columns"
import { NoteList, NoteListSkeleton } from "@/components/note-list"

/** /folders/[id] and its notes: the note list beside the open note. /folders/[id]/edit stays outside. */
export default function BrowseLayout({ children, params }: LayoutProps<"/folders/[id]">) {
  return (
    // BrowseColumns reads the URL's segments, which are only known at request time.
    <Suspense fallback={<NoteListSkeleton />}>
      <BrowseColumns
        list={
          <Suspense fallback={<NoteListSkeleton />}>
            <NoteList params={params} />
          </Suspense>
        }
      >
        {children}
      </BrowseColumns>
    </Suspense>
  )
}
