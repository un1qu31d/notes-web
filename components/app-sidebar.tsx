import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"
import { NotebookIcon, PlusIcon } from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { FolderTreeItem } from "@/components/folder-tree-item"
import { buildFolderTree, getFolders } from "@/lib/folders"

export function AppSidebar() {
  return (
    <Sidebar>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link href="/" />} className="font-semibold">
              <NotebookIcon />
              Notes
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Folders</SidebarGroupLabel>
          <SidebarGroupAction render={<Link href="/folders/new" />} title="Add folder">
            <PlusIcon />
            <span className="sr-only">Add folder</span>
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>
              <Suspense fallback={<FolderTreeSkeleton />}>
                <FolderTree />
              </Suspense>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}

async function FolderTree() {
  // Render at request time, not at build: the build must not depend on the API being up,
  // and a failure must not be baked into the static shell. getFolders() itself stays cached.
  await connection()

  let tree
  try {
    tree = buildFolderTree(await getFolders())
  } catch {
    return <SidebarNote>Couldn&apos;t load folders</SidebarNote>
  }

  if (tree.length === 0) return <SidebarNote>No folders yet</SidebarNote>
  return tree.map((node) => <FolderTreeItem key={node.id} node={node} />)
}

function SidebarNote({ children }: { children: React.ReactNode }) {
  return <li className="px-2 py-1.5 text-sm text-muted-foreground">{children}</li>
}

// Fixed widths: SidebarMenuSkeleton uses Math.random(), which Cache Components rejects while prerendering.
function FolderTreeSkeleton() {
  return ["70%", "55%", "62%"].map((width) => (
    <SidebarMenuItem key={width} className="flex h-8 items-center gap-2 px-2">
      <Skeleton className="size-4 rounded-md" />
      <Skeleton className="h-4" style={{ width }} />
    </SidebarMenuItem>
  ))
}
