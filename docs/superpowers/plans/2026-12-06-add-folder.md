# Add Folder Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home page linking to `/folders/new`, where a form creates a folder through `@un1qu31d/notes-sdk`.

**Architecture:** A Server Action calls `foldersCreate` on the Next.js server (notes-api has no CORS). The form is a Client Component using `useActionState` to show API errors; success redirects to `/?created=<path>`, which home reads inside `<Suspense>` (required with `cacheComponents`).

**Tech Stack:** Next 16.4 App Router (`cacheComponents: true`), React 19.3, shadcn base-nova (Base UI), `@un1qu31d/notes-sdk` 1.0.1.

**Spec:** `docs/superpowers/specs/2026-12-06-add-folder-design.md`

## Global Constraints

- SDK base URL = `process.env.NEXT_PUBLIC_API_URL`, the API origin **without** `/api`.
- SDK calls only from server code (Server Actions / Server Components).
- Copy: 409 → `A folder already exists at that path`; unreachable API → `Couldn't reach the notes API. Try again.`
- notes-web has no test runner; adding one is out of scope. Each task is verified with `npx tsc --noEmit`, `npm run lint`, and a browser check against `npm run dev` (port 3001).

## Review Focus

- Path with leading/trailing slashes (`/Projects/2026/`) — API normalizes; success message should show the API's returned `path`, not the raw input.
- Empty or whitespace-only path — blocked client-side by `required`, and server returns API 400 issue text under the field.
- `..` segments (`a/../b`) — API 400; its issue message must appear under the field, not a generic error.
- API down / wrong `NEXT_PUBLIC_API_URL` — `foldersCreate` throws; action must catch and return the unreachable copy, not crash the page.
- Typed value kept after an error — input uses `defaultValue={state.path}` so the user can fix it instead of retyping.

---

### Task 1: SDK client setup and create-folder action

**Files:**
- Create: `lib/notes-client.ts`
- Create: `app/folders/new/actions.ts`

**Interfaces:**
- Produces: `notesClient` side-effect module — importing `@/lib/notes-client` configures the shared SDK `client` once (`client.setConfig({ baseUrl })`); throws at import if the env var is missing.
- Produces: `type CreateFolderState = { path: string; error?: string }`
- Produces: `createFolder(prev: CreateFolderState, formData: FormData): Promise<CreateFolderState>` (`'use server'`). Reads `formData.get('path')`, calls `foldersCreate({ body: { path } })`. On `error`: 409 → constraint copy; 400 → `error.issues?.map(i => i.message).join('. ')` falling back to `error.message`; other → `error.message`. On thrown fetch → unreachable copy. On success → `redirect('/?created=' + encodeURIComponent(data.path))` (call `redirect` outside the try/catch).

- [ ] **Step 1:** Write both files.
- [ ] **Step 2:** Run `npx tsc --noEmit && npm run lint` — expect no errors.

### Task 2: Add folder page and form

**Files:**
- Create: `app/folders/new/page.tsx` (Server Component, metadata title `Add folder`)
- Create: `app/folders/new/create-folder-form.tsx` (`'use client'`)

**Interfaces:**
- Consumes: `createFolder`, `CreateFolderState` from Task 1.
- Produces: `CreateFolderForm()` — `useActionState(createFolder, { path: '' })`; Card with title "Add folder"; `Field` + `FieldLabel` "Path" + `Input name="path" required defaultValue={state.path} aria-invalid={!!state.error}` + `FieldDescription` "Use / for subfolders, e.g. Projects/2026" + `FieldError` with `state.error`; footer: submit `Button` ("Create folder", `Spinner` + disabled while pending) and Cancel `Link href="/"` styled with `buttonVariants({ variant: 'outline' })`.

- [ ] **Step 1:** Write both files; page centers the form (max-w-md).
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint` — no errors.
- [ ] **Step 3:** In the browser at `http://localhost:3001/folders/new`: submit `a/../b` → API issue under the field, value kept; submit an existing path → 409 copy.

### Task 3: Home page

**Files:**
- Modify: `app/page.tsx` (replace starter content)
- Modify: `app/layout.tsx` (metadata title `Notes`, description `Your notes vault`)

**Interfaces:**
- Consumes: route `/folders/new`.
- Produces: `Home({ searchParams }: PageProps<'/'>)` — heading "Notes", `Link href="/folders/new"` styled `buttonVariants()` with a `FolderPlus` icon "Add folder"; `<Suspense fallback={null}><CreatedNotice searchParams={searchParams} /></Suspense>` where `CreatedNotice` awaits `searchParams.created` and renders an `Alert` "Folder **{created}** created" when it's a string.

- [ ] **Step 1:** Write the changes; delete now-unused `public/next.svg` / `vercel.svg` references only (keep files).
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint && npm run build` — build succeeds with no blocking-prerender errors.
- [ ] **Step 3:** Browser: home → Add folder → create `Claude Test/2026-12-06` → lands on home with the notice; confirm via `GET <API>/api/folders` that `Claude Test/2026-12-06` exists; resubmit it → 409 copy.
- [ ] **Step 4:** Commit: `git add app lib docs && git commit -m "Add home page and add-folder form"`.
