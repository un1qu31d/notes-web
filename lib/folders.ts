import { cacheTag } from "next/cache"
import { foldersList, type Folder } from "@un1qu31d/notes-sdk"
import "@/lib/notes-client"

/** Cache tag for the folder list: Server Actions that change folders call updateTag(FOLDERS_TAG). */
export const FOLDERS_TAG = "folders"

export type FolderNode = Folder & { children: FolderNode[] }

/** Every folder in the vault. Cached until a Server Action updates FOLDERS_TAG; throws if the API fails. */
export async function getFolders(): Promise<Folder[]> {
  "use cache"
  cacheTag(FOLDERS_TAG)

  const { data, error } = await foldersList()
  if (error !== undefined || !Array.isArray(data?.items)) {
    // Throwing keeps the failure out of the cache, so the next request tries again.
    throw new Error("Couldn't load folders")
  }
  return data.items
}

/**
 * Nests folders by `parent`, sorted by name. The vault root (`parent === null`) is left out:
 * its children (`parent === ""`) become the top level.
 */
export function buildFolderTree(folders: Folder[]): FolderNode[] {
  const byPath = new Map<string, FolderNode>()
  for (const folder of folders) {
    if (folder.parent !== null) byPath.set(folder.path, { ...folder, children: [] })
  }

  const roots: FolderNode[] = []
  for (const node of byPath.values()) {
    const parent = node.parent ? byPath.get(node.parent) : undefined
    // A missing parent shouldn't happen (the API creates parents), but never drop a folder.
    ;(parent ? parent.children : roots).push(node)
  }

  const sort = (nodes: FolderNode[]) => {
    nodes.sort((a, b) => a.name.localeCompare(b.name))
    nodes.forEach((n) => sort(n.children))
  }
  sort(roots)
  return roots
}

/** True when `path` is `folder` itself or inside it. */
export function isSelfOrInside(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`)
}

/**
 * Folder paths offered as a parent, sorted. With `moving`, leaves out that folder and everything
 * inside it: the API refuses to move a folder into itself.
 */
export function parentOptions(folders: Folder[], moving?: string): string[] {
  return folders
    .filter((f) => f.parent !== null && (moving === undefined || !isSelfOrInside(f.path, moving)))
    .map((f) => f.path)
    .sort((a, b) => a.localeCompare(b))
}
