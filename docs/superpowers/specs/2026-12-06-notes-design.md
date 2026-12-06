# Notes: browse, add and edit — design

## Intent

notes-web can manage folders, but notes themselves appear nowhere. The owner wants to **browse notes clearly** first of all, and also **add and edit** them. Editing should feel like Obsidian: you click into a note and type, and it keeps looking like the finished page while you write. The notes are an Obsidian vault and also change outside this site, so the site must never silently overwrite a change made elsewhere, and it must never reformat a note it didn't mean to change.

## Goals

- A three-column layout: folders (the existing side menu) | the notes in the chosen folder | the open note.
- Read a note as formatted Markdown. Tags and the folder show at the top, and `[[wikilinks]]` are clickable.
- Edit in place with Obsidian-style live preview. Markdown symbols show only on the line the cursor is on, and every other line looks finished.
- Autosave. The note's text is saved exactly as typed, byte for byte.
- Create a note, rename it (inline title), move it to another folder, and delete it.
- Detect "changed since you opened it" and let the user choose what to do, without losing either version.

## Non-goals (for now)

- Searching all notes by title, and filtering by tag. The API supports both; they come later.
- Reordering notes by dragging (`foldersReorderNotes` exists; it comes later).
- Live-preview support for every Obsidian feature. Callouts, embeds (`![[…]]`), tables, math and footnotes show as plain Markdown at first.
- Real-time collaboration and offline editing.
- Auth.

## Anti-goals (a failure even if it "works")

- Any save that changes bytes the user didn't touch: frontmatter re-serialized, list markers normalized, escapes added.
- An autosave that overwrites a change made elsewhere without the user choosing to.
- Typing that feels laggy, or a page that jumps around while typing.

## Constraints

- **notes-api has no CORS.** Every SDK call runs on the Next.js server, either in Server Components or in Server Actions. The editor saves through a Server Action.
- **Next 16.4 with `cacheComponents` and `partialPrefetching`.** Read `node_modules/next/dist/docs/` before writing code (see `AGENTS.md`). Request-time data goes inside `<Suspense>`. Nothing that hits the API is cached across requests, because notes change outside the site (same reasoning as `getFolders()` in `lib/folders.ts`).
- **The SDK is generated from the live API spec** (`notes-sdk/openapi-ts.config.ts` reads `notes.ch1l4v3r7.com/api/docs-json`) and published to GitHub Packages. The API change ships first, then the SDK is republished, then notes-web bumps `@un1qu31d/notes-sdk`.
- **Every outside change goes through the notes API** (confirmed by the owner). Nothing writes to the database directly, so every edit bumps `updatedAt` through the API's update path. That's what makes the conflict check in §7 sound. If a direct writer is ever added, revisit §1.
- **The existing UI kit** is shadcn on Base UI (`components/ui/*`), with lucide icons, Tailwind 4, and `react-resizable-panels`, which is already installed.
- **The API's note model:** `id, title, folder, path, position, content, frontmatter, tags, aliases, links, createdAt, updatedAt`. `title` is the file name without `.md`. `(folder, title)` is unique, and a clash returns 409 `NOTE_ALREADY_EXISTS`. `PATCH /api/notes/{id}` accepts any of `title, folder, content, position`. Folders list their notes in order through `GET /api/folders/{id}/notes` (cursor-paged by position).

## Approaches considered

### Browsing layout

| | |
|---|---|
| A · Folder pages (a list page, then a full-width note) | Roomy, but moving between notes means going back to the list. |
| **B · Three columns (picked)** | Fastest to skim many notes. On a phone it collapses to one column at a time. |
| C · Notes inside the side-menu tree (Obsidian file explorer) | Direct, but no previews or tags while browsing, and a long menu. |

### Editor

| | |
|---|---|
| **A · CodeMirror 6 with custom live-preview decorations (picked)** | The document *is* the Markdown, so it saves byte for byte. It's the same engine Obsidian uses. It costs the most, because the live-preview layer is written per syntax feature. |
| B · Rich-text editor (Tiptap/Milkdown) with Markdown conversion | Polished quickly, but the round-trip reformats files and handles Obsidian syntax badly. That breaks an anti-goal. |
| C · Click a block to edit its raw Markdown | Safe and simple, but the mode switch is visible. It doesn't feel like Obsidian. |

### Detecting "changed since opened"

| | |
|---|---|
| A · New `version` column | Exact, but needs a migration. |
| **B · Compare `updatedAt` (picked by owner)** | No migration. The earlier worry about precision doesn't apply. `updatedAt` is written by Drizzle's `$onUpdate(() => new Date())` and read back through `pg` as a JS `Date`, so both sides are milliseconds. Two writes in the same millisecond are the only blind spot, which is negligible for one owner. |
| C · Content fingerprint | Misses renames and moves done elsewhere. |

## Design

### 1. API change (notes-api)

- `UpdateNote` gains an optional **`expectedUpdatedAt`** (ISO datetime string, `z.iso.datetime()`).
- In `NotesRepository.tryUpdate`, after `lockNote(tx, id)`: if `expectedUpdatedAt` was given and `current.updatedAt.getTime() !== Date.parse(expectedUpdatedAt)`, throw `ConcurrentModificationException(`Note ${id}`)`. That exception already exists and maps to 409 `CONCURRENT_MODIFICATION`.
- `expectedUpdatedAt` alone isn't a change. The "at least one of title, folder, content or position" refine still applies to the other fields.
- Document the 409 on `PATCH /notes/{id}` in the controller's `@ApiResponse` list. Add unit tests next to `notes.service.spec.ts` / `note.schemas.spec.ts` for matching, stale and omitted values.
- **Exact lookup for wikilinks** *(builder-check call)*: `GET /api/notes` gains an optional `name` filter. It matches notes whose title equals the value, or whose `aliases` contain it, case-insensitively and exactly. Today's `q` is only a substring match on the title, sorted newest-first and capped at 100, so it can't resolve links reliably.
- Then the owner deploys the API and republishes the SDK *(builder-check call)*. The builder stops after step 1, hands over, and continues once the new SDK version exists. Both of those steps are production actions that need the owner's credentials.

### 2. Routes and layout (notes-web)

- `app/folders/[id]/layout.tsx` renders the middle column, which lists the folder's notes, plus `{children}` for the right column. Because the note list lives in the layout, opening another note doesn't reload it.
- `app/folders/[id]/page.tsx` is the right column with nothing open. It shows "Select a note", or an empty-folder message with a "New note" button.
- `app/folders/[id]/notes/[noteId]/page.tsx` is the open note.
- The existing `app/folders/[id]/edit` route stays as it is. The edit page must keep rendering full-width and must not inherit the notes column. Restructure with a route group if needed, for example `app/folders/[id]/(browse)/…`.
- The side menu changes so that **clicking a folder opens `/folders/{id}`**. In `folder-tree-item.tsx`, a folder with children keeps its chevron for expanding and collapsing, while clicking the name navigates. The current folder is highlighted.
- The columns use `react-resizable-panels` (shadcn `resizable`) for the middle and right columns on desktop. Widths are remembered in localStorage.
- **On a phone (< md):** `/folders/{id}` shows only the list, and a note route shows only the note, with a back arrow to the list. The side menu stays behind its existing trigger.
- **Vault root** *(builder-check call)*: `buildFolderTree` hides the root folder, so notes at the vault root would be unreachable. The side menu gets a **Vault root** row above the folders that links to `/folders/{rootId}`. It has no ⋯ menu and can't be edited or deleted. "New note" works there like in any folder.
- The home page `/` keeps its folder notices. With no folder chosen, the middle and right columns show a short prompt to pick a folder.

### 3. Note list (middle column)

- The header shows the folder name and a **+** button (new note).
- Rows come from `foldersListNotes` in `position` order. Each row shows the title and the first line of the body (frontmatter stripped, Markdown symbols removed), one line, truncated. The open note is highlighted.
- Paging: load 50, with "Load more" using `nextCursor`. Infinite scroll can come later.
- Empty folder: "No notes yet" plus a New note button.

### 4. Open note (right column)

- **Header:** the inline title, which is editable. It's followed by the folder, tags and "edited …" (date-fns relative time), then a ⋯ menu with **Move to folder…** and **Delete…**.
- **Body:** the CodeMirror editor, always editable. There's no separate read mode, because live preview *is* the reading view: it looks finished until you put the cursor in it.
- **Frontmatter:** shown as a compact read-only "Properties" block above the body. The body's raw text still contains it, so it's saved untouched. When the cursor enters the frontmatter lines, they show as raw YAML and can be edited.

### 5. Editor (CodeMirror 6)

- Packages: `@codemirror/state`, `@codemirror/view`, `@codemirror/lang-markdown` (GFM), `@codemirror/language`, and `@lezer/markdown`. Write a thin client component, without a React wrapper library, so the editor is created and destroyed in one `useEffect` and is never re-created on re-render.
- **Live-preview extension:** a `ViewPlugin` that walks the Lezer syntax tree for the visible ranges. It hides markup with `Decoration.replace` and styles content with `Decoration.mark`/`line`, **except on lines that touch the selection**, where the raw Markdown shows. First set:
  - headings `#`–`######`: hide the marks, style by size
  - **bold**, *italic*, ~~strike~~, `inline code`
  - bullet and numbered lists. Task items `- [ ]`/`- [x]` become clickable checkboxes, and toggling one edits the text.
  - blockquotes, horizontal rules, fenced code blocks (monospace background; Shiki highlighting can come later)
  - links `[text](url)`: show the text, Cmd/Ctrl-click opens the URL
  - **wikilinks `[[target|alias]]`** through a small Lezer extension or a regex decoration. They show the alias or target as a link. A click navigates (see below).
  - `#tags` styled as chips
- Anything not on the list shows as plain Markdown text. Nothing is ever rewritten.
- Styling uses the app's Tailwind and CSS variables, with a readable measure (~70ch) and the light/dark theme from `globals.css`.
- **Wikilink navigation:** a click calls a Server Action `resolveWikilink(target)`. It uses the new `notesList({ name: target })` (see §1) and prefers a title match over an alias match, then a note in the same folder, then navigates to `/folders/{folderId}/notes/{id}`. If nothing matches, it shows a toast: "No note named X". Creating the note from that toast can come later.

### 6. Saving

- **Autosave:** about 1 s after the last edit, and immediately on blur or before leaving the page. It calls the Server Action `saveNote(id, { content?, title?, expectedUpdatedAt })`, which sends one save at a time per note. Edits made during a save go out in the next one.
- After a successful save, the returned `updatedAt` becomes the new expected value. The list row's preview and "edited" time refresh through `refresh()`, which is the same mechanism folder actions use.
- **Status marker** in the header: "Saving…", "Saved", or "Couldn't save — retrying". On network or 5xx errors it retries with backoff. The text stays in the editor the whole time.
- **Unsaved edits:** a `beforeunload` guard while a save is pending. A pending save is flushed before in-app navigation.
- **Title:** saved on Enter or blur. A 409 `NOTE_ALREADY_EXISTS` shows inline: "A note with that name already exists here". A 400 shows the API's validation message. After a rename the URL doesn't change, because it uses the id.

### 7. Conflict ("changed since you opened it")

- When a save gets 409 `CONCURRENT_MODIFICATION`, autosave pauses and a bar appears above the note: *"This note changed somewhere else."*
  - **Load latest:** copy the user's current text to the clipboard, then load the server's version into the editor and reset the expected `updatedAt`. A toast confirms "Your version was copied to the clipboard". If clipboard access is denied, the bar first shows the user's text in a read-only dialog to copy by hand.
  - **Keep mine:** fetch the latest `updatedAt`, then save again with it. This overwrites the other change on purpose.
- **Invalid frontmatter** *(builder-check call)*: the API rejects (400) any content whose YAML properties don't parse, and half-typed YAML is normal while editing it. Autosave keeps the API's rule. It pauses, the status marker shows the API's message (for example "Invalid frontmatter (line 3): …"), the `beforeunload` guard stays on, and saving resumes once the YAML parses. This doesn't count as a conflict and shows no bar.
- A 404 on save means the note was deleted elsewhere. The bar says so and offers **Restore here**, which creates the note again with the user's text in the same folder.

### 8. Create, move, delete

- **New note (+):** a Server Action creates `Untitled` in the folder with empty content. If that title is taken (409), it tries `Untitled 2`, `Untitled 3` and so on. It then navigates to the new note with the title selected for typing.
- **Move to folder…:** a dialog that reuses `ParentPicker` from `app/folders/parent-picker.tsx`. It calls `notesUpdate({ folder, expectedUpdatedAt })`, then navigates to the note under its new folder. A clash with an existing title shows the 409 message.
- **Delete…:** an AlertDialog ("Delete 'Roadmap'? This can't be undone.") calls `notesRemove`, then goes to `/folders/{id}`. A 404 counts as already deleted, which matches how folders behave.
- Every create, move and delete calls `refresh()`, so the note list and the side-menu counts update.

### 9. Errors and loading

- Each column has its own `<Suspense>` skeleton.
- If the API is down, the column shows "Couldn't load notes" or "Couldn't load this note". It never shows a blank page.
- An unknown folder or note id gives the `notFound()` page.

## Delivery order

1. API: `expectedUpdatedAt`, with tests. Deploy, then republish the SDK.
2. Three-column browsing with the read-only list, and the note shown in CodeMirror with live preview but **not saving** yet.
3. Autosave with conflict handling, plus inline title.
4. New, move and delete.

Each step is usable on its own and can ship separately.

## Left to the builder

- Exact markup, spacing and type scale, within the existing shadcn look.
- How wikilinks are parsed (a Lezer extension or decorations over a regex).
- The exact debounce and backoff numbers.
- The live-preview CSS details, such as heading sizes and checkbox look.
- Whether `resolveWikilink` also matches `folder/title` targets. It should if it's cheap.
