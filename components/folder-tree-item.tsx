"use client"

import { ChevronRightIcon, FolderIcon } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
} from "@/components/ui/sidebar"
import type { FolderNode } from "@/lib/folders"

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
        <SidebarMenuButton render={<div />} title={node.path} className="ps-8">
          {label}
        </SidebarMenuButton>
        <SidebarMenuBadge>{node.noteCount}</SidebarMenuBadge>
      </SidebarMenuItem>
    )
  }

  return (
    <Collapsible render={<SidebarMenuItem />} className="group/folder">
      <CollapsibleTrigger render={<SidebarMenuButton title={node.path} />}>
        <ChevronRightIcon className="transition-transform group-data-[open]/folder:rotate-90" />
        {label}
      </CollapsibleTrigger>
      <SidebarMenuBadge>{node.noteCount}</SidebarMenuBadge>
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
