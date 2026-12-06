import { expect, it } from "vitest"
import type { Folder } from "@un1qu31d/notes-sdk"
import { rootFolder } from "@/lib/folder-tree"

it("rootFolder finds the folder with parent null", () => {
  const folders = [
    { id: 2, path: "A", parent: "" },
    { id: 1, path: "", parent: null },
  ] as Folder[]
  expect(rootFolder(folders)?.id).toBe(1)
  expect(rootFolder([])).toBeUndefined()
})
