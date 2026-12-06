"use client"

import Link from "next/link"
import { useActionState, useState } from "react"
import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenuAction, useSidebar } from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"
import { deleteFolder } from "@/app/folders/actions"
import type { FolderNode } from "@/lib/folder-tree"

/** The ⋯ menu on a folder in the side menu: Edit, Delete. */
export function FolderActions({ node }: { node: FolderNode }) {
  const [confirming, setConfirming] = useState(false)
  const { setOpenMobile } = useSidebar()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <SidebarMenuAction className="opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 data-popup-open:opacity-100 max-md:opacity-100" />
          }
        >
          <MoreHorizontalIcon />
          <span className="sr-only">Actions for {node.path}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" className="w-40">
          <DropdownMenuItem
            render={<Link href={`/folders/${node.id}/edit`} />}
            onClick={() => setOpenMobile(false)}
          >
            <PencilIcon />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteFolderDialog node={node} open={confirming} onOpenChange={setConfirming} />
    </>
  )
}

function countContents(node: FolderNode): { folders: number; notes: number } {
  return node.children.reduce(
    (total, child) => {
      const inner = countContents(child)
      return { folders: total.folders + 1 + inner.folders, notes: total.notes + inner.notes }
    },
    { folders: 0, notes: node.noteCount },
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

function DeleteFolderDialog({
  node,
  open,
  onOpenChange,
}: {
  node: FolderNode
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { folders, notes } = countContents(node)
  const empty = folders === 0 && notes === 0
  // Only a folder the user was told has contents is deleted with recursive=true. If something is
  // added after the page loaded, the API refuses (409) instead of deleting what they never saw.
  const [state, formAction, pending] = useActionState(deleteFolder.bind(null, node.id, node.path, !empty), {})
  const { setOpenMobile } = useSidebar()

  const contents = [folders > 0 && plural(folders, "subfolder"), notes > 0 && plural(notes, "note")]
    .filter(Boolean)
    .join(" and ")

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <form action={formAction} onSubmit={() => setOpenMobile(false)} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{node.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {empty ? (
                <>This folder is empty. This can&apos;t be undone.</>
              ) : (
                <>
                  <strong className="font-medium text-foreground">{node.path}</strong> has {contents}. They&apos;ll all
                  be deleted. This can&apos;t be undone.
                </>
              )}
            </AlertDialogDescription>
            {state.error && (
              <p role="alert" className="text-sm text-destructive">
                {state.error}
              </p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending && <Spinner />}
              {empty ? "Delete" : "Delete everything"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
