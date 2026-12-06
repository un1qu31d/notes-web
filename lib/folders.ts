import { cache } from "react"
import { foldersList, type Folder } from "@un1qu31d/notes-sdk"
import "@/lib/notes-client"

// The pure folder helpers live in ./folder-tree so client components can use them without pulling
// the SDK and its client setup into the browser bundle.

/**
 * Every folder in the vault, fresh from the API on each request (React's cache() only shares one
 * fetch between the side menu and the page within a request). Not "use cache": folders also change
 * outside this site, and a cached list showed stale folders for 15+ minutes. Throws if the API fails.
 */
export const getFolders = cache(async (): Promise<Folder[]> => {
  const { data, error } = await foldersList()
  if (error !== undefined || !Array.isArray(data?.items)) throw new Error("Couldn't load folders")
  return data.items
})
