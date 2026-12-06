# Add folder page — design (small change)

**Intent:** first step toward notes pages in notes-web: a home page that links to an Add folder page whose form creates a folder through `@un1qu31d/notes-sdk`.

**Goals:** home page with a link to `/folders/new`; a form there that calls `foldersCreate({ body: { path } })` and shows API errors.
**Non-goals:** listing folders/notes, editing, deleting, auth.

**Constraints:** notes-api has no CORS, so the SDK must be called from the Next.js server. `CreateFolder` is just `{ path }`; the API creates missing parents. Next 16 with `cacheComponents` — follow `node_modules/next/dist/docs/`.

**Approaches**
- Server Action calling the SDK (picked): no CORS, works without JS, least code.
- Client component calling the SDK in the browser: blocked by missing CORS.
- Route handler proxy + client fetch: works, but duplicates what a Server Action gives.

**Design**
- `lib/notes-client.ts` (server-only): `client.setConfig({ baseUrl: NEXT_PUBLIC_API_URL })`.
- `app/page.tsx`: "Notes" heading + button-link to `/folders/new`; shows "Folder X created" when redirected with `?created=`.
- `app/folders/new/page.tsx` + client form using `useActionState`: one Path field with hint, Submit/Cancel, pending state.
- `app/folders/new/actions.ts`: calls `foldersCreate`; 409 → "A folder already exists at that path"; 400 → API issues; success → redirect `/?created=<path>`.

**Left to the builder:** exact markup and shadcn components used.

## Addendum: folder side menu (approved 2026-12-06)

- shadcn `Sidebar` in the root layout; collapses behind a trigger on mobile.
- Folders nested by `parent` (root hidden), collapsible, note count badge; "No folders yet" / "Couldn't load folders"; + links to `/folders/new`. Folders aren't clickable yet.
- `getFolders()` is `'use cache'` with `cacheTag("folders")`; the create action calls `updateTag("folders")`. The tree renders at request time (`connection()` inside Suspense) so the build never calls the API and a failure isn't baked into the static shell.

## Addendum: parent picker (2026-12-06)

- The Path field is replaced by **Parent folder** (searchable combobox of existing folders, default "Vault root") and **Name**, so parents can't be misspelled.
- The action joins them into `path` for the existing `CreateFolder` body — no API change needed. Names containing `/` or `\` are rejected so a typed parent can't sneak back in.
- If folders can't load, the form still works with only the vault root.
