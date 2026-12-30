<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Where code goes

The root README maps `src/` ("Frontend source"). The rules behind it:

- **Routes stay thin.** A page in `src/app/` reads its params inside `<Suspense>` and renders a
  component from `src/features/<screen>/`. Pages under `(site)/` get the nav; the reader doesn't.
- **One folder per screen** in `src/features/`, with its queries (`*.data.ts`, `'use cache'`), its
  server functions and its components. A feature may import another feature's parts (the feed
  uses the player and the artwork's pairing); `src/components/` and `src/lib/` never import a
  feature.
- **Generic before copied.** When a second screen needs something, move it to `src/components/`
  (UI) or `src/lib/` (logic, shared GraphQL fragments) instead of copying it.
- **Data:** queries are typed documents from `@/gql` run with `gql()` on the server. The browser
  never calls the API: it calls a `"use server"` function. Run `pnpm codegen` after changing a
  query, and commit `src/gql/`.
- **Long lists load as the reader scrolls:** `useInfinite` and `InfiniteEnd`
  (`components/infinite.tsx`) over a server function that returns `{ items, next }`; pictures of
  different heights go in `Masonry` (`components/masonry.tsx`), which never moves what's shown. A
  constant shared by a server component and a `"use client"` file lives in a plain module: imported
  from the client file, the server gets a reference, not the value.
- **Design tokens** are CSS variables in `src/app/globals.css` (`bg-page`, `text-ink`,
  `font-display`…), with the night palette under `[data-theme="night"]`. Use them, not raw colours;
  the reader has its own papers (`--r-*`, `features/reader/settings.ts`).
- **Accounts:** read who is signed in with `getAccount()` behind `<Suspense>`, never in
  `'use cache'`. A server function calls the API as the visitor with `callApi()`
  (`lib/session.ts`). Likes and saves are `LikeButton` / `SaveButton`
  (`components/work-state.tsx`): one batched call loads every button's state on a page, and a
  guest who clicks is asked to sign in. "Save to gallery" is `SaveToCollectionButton`
  (`features/collections/collections-dialog.tsx`, one dialog for save to, new and edit). A control for something accounts can't do yet uses
  `AccountButton` / `useAskForAccount()`.
- **Tests:** Vitest beside the code (`*.test.ts`) for logic; check screens in the running app.
