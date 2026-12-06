"use client"

import { ChevronRightIcon, FolderIcon } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
} from "@/components/ui/sidebar"
import { FolderActions } from "@/components/folder-actions"
import type { FolderNode } from "@/lib/folders"

// The ⋯ button takes the badge's place on hover/focus; on phones (no hover) both show side by side.
const BADGE =
  "transition-opacity group-hover/row:opacity-0 group-focus-within/row:opacity-0 group-has-data-popup-open/row:opacity-0 max-md:end-7 max-md:opacity-100"

export function FolderTreeItem({ node }: { node: FolderNode }) {
  const label = (
    <>
      <FolderIcon />
      <span className="truncate">{node.name}</span>
    </>
  )

  // Folders aren't clickable yet: there is no folder page.
  if (node.children.length === 0) {
    return (
      <SidebarMenuItem>
        <div className="group/row relative">
          <SidebarMenuButton render={<div />} title={node.path} className="ps-8">
            {label}
          </SidebarMenuButton>
          <SidebarMenuBadge className={BADGE}>{node.noteCount}</SidebarMenuBadge>
          <FolderActions node={node} />
        </div>
      </SidebarMenuItem>
    )
  }

  return (
    <Collapsible render={<SidebarMenuItem />} className="group/folder">
      {/* Its own hover group: hovering a subfolder mustn't reveal this row's ⋯ button. */}
      <div className="group/row relative">
        <CollapsibleTrigger render={<SidebarMenuButton title={node.path} />}>
          <ChevronRightIcon className="transition-transform group-data-[open]/folder:rotate-90" />
          {label}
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
