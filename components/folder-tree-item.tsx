"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { ChevronRightIcon, FolderIcon, HomeIcon } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  useSidebar,
} from "@/components/ui/sidebar"
import { FolderActions } from "@/components/folder-actions"
import { useSaveBeforeNavigate } from "@/components/editor/leave-guard"
import type { FolderNode } from "@/lib/folder-tree"

// The ⋯ button takes the badge's place on hover/focus; on phones (no hover) both show side by side.
const BADGE =
  "transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0 group-has-data-popup-open/row:opacity-0 max-md:end-7 max-md:opacity-100"

/**
 * A link to the folder's notes; highlighted while that folder is open. Closes the menu on phones.
 * Saves the open note's pending edit first, like the other in-app links.
 */
function FolderLink({ id, title, children }: { id: number; title: string; children: React.ReactNode }) {
  const params = useParams<{ id?: string }>()
  const { setOpenMobile } = useSidebar()
  const saveFirst = useSaveBeforeNavigate()
  const href = `/folders/${id}`
  return (
    <SidebarMenuButton
      render={<Link href={href} onNavigate={saveFirst(href)} onClick={() => setOpenMobile(false)} />}
      isActive={params.id === String(id)}
      title={title}
      className="ps-8"
    >
      {children}
    </SidebarMenuButton>
  )
}

/** The vault root's row above the tree. It has no ⋯ menu: the root can't be edited or deleted. */
export function VaultRootItem({ id, noteCount }: { id: number; noteCount: number }) {
  return (
    <SidebarMenuItem>
      <FolderLink id={id} title="Vault root">
        <HomeIcon />
        <span className="truncate">Vault root</span>
      </FolderLink>
      <SidebarMenuBadge>{noteCount}</SidebarMenuBadge>
    </SidebarMenuItem>
  )
}

/** True when the folder with id `id` is somewhere below `node`. */
function hasDescendant(node: FolderNode, id: string | undefined): boolean {
  return node.children.some((child) => String(child.id) === id || hasDescendant(child, id))
}

export function FolderTreeItem({ node }: { node: FolderNode }) {
  const params = useParams<{ id?: string }>()
  const link = (
    <FolderLink id={node.id} title={node.path}>
      <FolderIcon />
      <span className="truncate">{node.name}</span>
    </FolderLink>
  )

  if (node.children.length === 0) {
    return (
      <SidebarMenuItem>
        <div className="group/row relative">
          {link}
          <SidebarMenuBadge className={BADGE}>{node.noteCount}</SidebarMenuBadge>
          <FolderActions node={node} />
        </div>
      </SidebarMenuItem>
    )
  }

  return (
    // Starts open when the current folder is inside it, so the highlighted row is visible.
    <Collapsible render={<SidebarMenuItem />} className="group/folder" defaultOpen={hasDescendant(node, params.id)}>
      {/* Its own hover group: hovering a subfolder mustn't reveal this row's ⋯ button. */}
      <div className="group/row relative">
        {link}
        {/* Only the chevron expands/collapses; the name navigates. */}
        <CollapsibleTrigger
          aria-label={`Show or hide folders in ${node.name}`}
          className="absolute start-1 top-1.5 flex size-5 items-center justify-center rounded-md text-sidebar-foreground outline-hidden hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>svg]:size-4"
        >
          <ChevronRightIcon className="transition-transform group-data-[open]/folder:rotate-90" />
        </CollapsibleTrigger>
        <SidebarMenuBadge className={BADGE}>{node.noteCount}</SidebarMenuBadge>
        <FolderActions node={node} />
      </div>
      <CollapsibleContent>
        <SidebarMenuSub className="me-0 pe-0">
          {node.children.map((child) => (
            <FolderTreeItem key={child.id} node={child} />
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  )
}
