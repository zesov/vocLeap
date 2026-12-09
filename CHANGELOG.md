# Changelog

All notable changes to **Vocleap** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [0.13.0] - 2026-12-09

### Added
- **Firebase authentication** — Google and email/password sign-in through Firebase Auth, with automatic linking of a Firebase identity to an existing local account by email. Local email/password sign-in stays as a fallback when Firebase is not configured, and the sign-in forms hide while offline (sign-in needs the network in both modes).

## [0.12.0] - 2026-12-02

### Restored
- **Search on My Words & Review History pages** — Added search input with debounced client-side filtering (by word/translation). The backend doesn't yet support server-side search, so filtering is done in-memory for now.

## [0.11.2] - 2026-12-01

### Fixed
- **Tailwind CSS warnings eliminated** — Replaced arbitrary values with standard utilities across `NavBar.tsx`, `PWAInstallPrompt.tsx`, and `review-history/page.tsx`:
  - `max-w-[160px]` → `max-w-40`
  - `min-h-[44px]` → `min-h-11` (3×)
  - `min-h-[40px]` → `min-h-10`
  - `flex-shrink-0` → `shrink-0` (5×)
  - `break-words` → `wrap-break-word`

### Improved
- **Review History mobile layout** — Card-based layout on `< 768px` viewports; desktop retains the 7-column table. Cards show word, translation, rating prominently with secondary metadata (interval, reps, ease/FSRS) as wrapping chips. Implemented via `md:hidden` / `hidden md:block` — no JS breakpoint logic, zero hydration risk.

## [0.11.1] - 2026-12-01

### Changed
- **Next.js 16.4.6 / React 19.3.1** — Bumped from Next.js 16.4.3 (React 19.3.0) to patch 16.4.6 with React 19.3.1; Turbopack remains the default bundler (`package.json`, `bun.lock`).

### Fixed
- **Dictionary definitions now preserve full structure** — `partOfSpeech` and per-definition `examples` are no longer lost when saving a word from the dictionary. The `definitions` field is now stored as `DictionaryDefinition[]` (object with `partOfSpeech`, `definition`, `examples[]`) instead of a flat `string[]`. Backward-compatible parsing converts legacy `string[]` entries on read. Review sessions and the Words page now render definitions grouped by part of speech with their associated examples (`lib/db/operations.ts`, `lib/local-db/operations.ts`, `lib/local-db/payloads.ts`, `lib/sync/server-pull.ts`, `lib/sync/types.ts`, `lib/data/types.ts`, `components/DictionaryLookup.tsx`, `components/ReviewSession.tsx`, `app/(app)/words/page.tsx`, `lib/local-db/backfill.ts`, `app/api/reviews/route.ts`).

## [0.11.0] - 2026-12-01

### Added
- **Product Hunt launch preparation** — Updated README with launch-ready messaging, screenshots, and privacy/security highlights. Added Product Hunt badge and embed.

## [0.11.0] - 2026-11-27 (Product Hunt Launch)

### Added
- **Offline-first PWA with full local SQLite** — Review vocabulary on the subway, sync when back online
- **Switchable SRS algorithms** — SM-2 (default) or FSRS per user, with interval previews on rating buttons
- **Cross-device review queue sync** — Your position in the review queue persists across devices
- **Wiktionary-powered dictionary** — Multilingual definitions, IPA phonetics, examples, audio — no account needed
- **Batch word import** — Drop in `.txt`, `.json`, or `.csv` word lists
- **Self-hostable on your own infrastructure** — Vercel + Turso, or any Node.js host with SQLite

### Changed
- **Complete architecture rewrite** — Client-side WASM SQLite in a Web Worker, local-first writes with oplog-based sync
- **Region-colocated Vercel functions** — Sub-millisecond database latency via `sin1` colocated with Turso

### Fixed
- **Offline navigation hijack** — Service worker no longer reloads the wrong page on network changes
- **iOS database corruption** — OPFS pool preserved on init failure, short-read truncation patched
- **Sync pause recovery** — Rejected ops can be discarded to unblock the queue

## [0.10.3] - 2026-11-18

### Added
- **Network watchdog / bad-network resilience** — Every client-side fetch now has a timeout (remote 6 s, dictionary 20 s, sync 15 s); a hanging request fails fast instead of freezing the UI. Bootstrap sync races a 2.5 s deadline — the local DB publishes immediately and the pull continues in the background. Pages showing nothing (offline cold start) automatically re-fetch when the first pull merges data (`lib/data/fetch-timeout.ts`, `lib/deadline.ts`, `lib/data/data-version.ts`, `components/LocalDbInit.tsx`).
- **Local-first word creation** — `saveWord` writes the word row and its sync op in one atomic batch, working fully offline; the op pushes when connectivity returns. New `DataApi.saveWords` routes bulk imports through the same local-first path (`lib/data/local.ts`, `lib/local-db/operations.ts`, `lib/data/api.ts`).
- **Offline dictionary escape hatch** — When a lookup fails on a bad network, DictionaryLookup offers "Save word anyway" to store a bare word; the background backfill job enriches it (translation, phonetic) once back online (`components/DictionaryLookup.tsx`, `lib/local-db/backfill.ts`, `lib/local-db/sync/engine.ts`).
- **Cross-device duplicate adoption** — Two devices creating the same word offline under different UUIDs are merged: `mergePullPage` finds the local same-text row, remaps its reviews (last-reviewed LWW) and history to the surviving UUID, rewrites pending review/history ops to the surviving UUID, and deletes the duplicate. A pending duplicate defers the incoming insert instead of violating the unique index (`lib/local-db/sync/merge.ts`).
- **Dictionary search clear button** — The word input now shows an × icon to clear the query, result, and all messages (`components/ui/Input.tsx`, `components/DictionaryLookup.tsx`).
- **Public pages boot local DB** — The `(public)` layout now mounts `LocalDbInit` + `SyncStatus` for signed-in users, so a direct `/dictionary` load can use the dict cache and offline save (`app/(public)/layout.tsx`).

### Changed
- **SyncStatus calm timeout banner** — Timed-out syncs show "Network too slow — sync paused for now and will retry automatically" instead of an error wall (`components/SyncStatus.tsx`).
- **ReviewSession late-merge rescue** — An offline cold start (queue loaded before the first pull) re-fetches when the pull merges data, but only while no session has started (`components/ReviewSession.tsx`).
- **Words page offline empty state hint** — "You're offline — your words will appear here after the first sync" (`app/(app)/words/page.tsx`).
- **Playwright webServer** — Pinned `__NEXT_AGENT_UPGRADE=security` + `CI=1` so the Next 16 upgrade nudge never stops the dev server mid-run; cold-start timeout 240 s (`playwright.config.ts`).

### Fixed
- **Import while offline** — File imports now work offline via the local-first facade; no online gate (`app/(app)/words/page.tsx`).
- **Timeout error surfacing** — Sync timeout errors surface as `ApiError("Network request timed out", 0)` and are retried by the 60 s scheduler (`lib/data/fetch-timeout.ts`, `lib/local-db/sync/engine.ts`).

## [0.10.2] - 2026-11-14

### Fixed
- **Review stats line formatting** — The card footer printed raw floating-point intervals (`Last interval: 1.999996875 days` for a nominal 2-day interval) because the 1–7 day branch of `formatInterval()` never rounded; it now rounds to one decimal place (`2.0 days`), and the FSRS stability value no longer carries a redundant `d` suffix (`D: 10.0 • S: 0.2`) (`9d4407f`)

## [0.10.1] - 2026-11-14

### Changed
- **Automatic `main` → `dev` backmerge** — `scripts/release.ts` gained a step 8 that checks out `dev`, merges `main`, and pushes `origin dev` after a release, so the preview branch never lags behind the release commit (`CHANGELOG.md`/`package.json` bumps land on `main` only); it is non-fatal (prints the manual commands if it fails), skipped via `--skip-backmerge` or when the release branch isn't `main`, and the branch allowlist is now just `main`/`master` — `CONTRIBUTING.md`/`AGENTS.md` document the dev-preview branching model (`b417e46`, `46d25d5`)

### Fixed
- **Review history rating labels** — The history table labelled stored ratings off a stale map (1/2 both "Hard", 3 "Good", 4 "Easy", 5 "Perfect") even though ratings are stored on the SM-2 scale (`again=0, hard=3, good=4, easy=5`) and the review buttons say Again/Hard/Good/Easy; the labels now match the buttons and legacy/unknown values fall back to "Again" (the unused `RATING_LABELS` export in `lib/srs/sm2.ts` is removed) (`12a830b`)

## [0.10.0] - 2026-11-12

### Added
- **Rejected-op discard** — A server-rejected sync op used to sit at the head of the oplog forever, blocking every later change with no way out; the paused banner now carries the rejected op id and a Discard button (next to Retry) that removes the poison op from the oplog after a confirm (`SyncStatus.rejectedOpId` + `discardRejectedOp()` in `lib/local-db/sync/engine.ts`) and immediately re-syncs (`a521b64f`)

### Changed
- **Release script hardening** — `scripts/release.ts` no longer routes changelog text through `bash -c` (backticks/quotes in entries could execute as command substitution while tagging); every git step aborts on failure so a tag can never precede the release commit; an empty `[Unreleased]` aborts without `--allow-empty` and its entries now move under the new version header (no more content stranded under an older version); non-release branches get a real confirmation prompt (`--yes` for non-interactive runs); `tsc --noEmit` + unit tests gate the tag (`--skip-checks` to bypass); bumping drops a prerelease suffix instead of carrying it (`1.0.0-beta.1 --patch` → `1.0.0`); prereleases are excluded from the latest-tag baseline; GitHub Release notes go through `--notes-file`; release dates use the local calendar day
- **Project context** — `AGENTS.md` rewritten to describe the current architecture (client-side WASM SQLite in a worker, local-first writes, the oplog push/pull protocol and its invariants); the previous version still described the retired dual-backend `DB_MODE` design (`a521b64f`)
- **FSRS interval previews** — In FSRS mode the rating buttons no longer fall back to SM-2 numbers while the preview loads (the frozen SM-2 columns are wrong for every rating): a placeholder shows until the preview arrives; sub-day intervals now read as hours ("3 hours") instead of "< 1 day" (`a7ad8840`)

### Fixed
- **Paused sync was invisible** — after a rejected push the sync cycle kept running and its success path emitted `idle`, wiping the paused phase: the banner (and its Retry/Discard buttons) never appeared; the cycle now stops on rejection and keeps the phase and rejected op id visible (`a521b64f`)
- **Push loop re-sent rejected ops** — `pushPendingOps` returned the pending count instead of the settled count on rejection, so `runSyncOnce` re-pushed the same rejected op up to `MAX_PUSH_BATCHES` times per cycle (`a521b64f`)
- **Offline FSRS interval preview** — The local path read the frozen SM-2 `interval` column, echoing the same stale value for all four ratings; it now runs the exact same `previewFsrsIntervals(resolveFsrsState(...))` math as the server's `action=intervals` handler (`a7ad8840`)

## [0.9.1] - 2026-11-12

Housekeeping only — dropped the hardcoded default Turso URL and gitignored agent docs; nothing user-facing.

## [0.9.0] - 2026-11-11

### Added
- **Offline-first PWA via Serwist** — `next-pwa` (webpack-only, never produced a service worker under Turbopack) is replaced by `@serwist/turbopack`; `app/sw.ts` precaches build assets (NetworkFirst documents, NetworkOnly API, CacheFirst buckets for SQLite WASM engines and Turbopack worker chunks), `app/~offline` is the fallback page, and `components/SWWarmup.tsx` re-caches the first-visited page so reloads before the worker takes control don't hit the fallback (`a0cfaacc`)
- **Turbopack worker URL shim** — `lib/pwa/turbopack-worker-shim.ts` rewrites the worker bootstrap `#params=` fragment into a `?params=` query before construction, because the Cache API strips fragments and the precached local-DB worker failed offline with `Missing worker bootstrap config` (`ec2585e3`)
- **PNG app icons** — 192/512/maskable-512 + apple-touch-icon generated by `scripts/generate-icons.mjs` and declared in `public/manifest.json` (`15cac2af`)
- **Production-build offline e2e** — `playwright.pwa.config.ts` + `tests/e2e/pwa-offline.spec.ts` build a real production bundle and verify every app page loads and the local database boots with the network fully disabled (`e180898f`)

### Fixed
- **Offline navigation hijack** — Chromium fires a spurious `online` event in the outgoing document while an offline navigation swaps renderers (`navigator.onLine` still reports false); SerwistProvider's default reload-on-online reloaded the stale page and superseded the pending navigation, so `reloadOnOnline` is now `false` — reconnection is handled by the local-DB sync engine (`4ca998bb`)
- **Review session reset** — the remote→local database swap recreated `fetchReviews` mid-session, re-running the queue effect and restoring from position state still inside its 100ms debounce window: a session visibly reset to "New Word 1 of N", the pending server save was clobbered, and mid-rating clicks timed out; `fetchReviews` now reads the facade through a ref and the re-fetch only runs while no session has loaded (preserving the offline cold-start rescue) (`d049748d`)
- **Rating durability on reload/close** — ratings written to the local database only reached the server via a 250ms debounced push, so finishing a session and reloading immediately resurrected the last word as new; the sync trigger now pushes pending ops the moment a write lands, and a keepalive flush on pagehide ships anything still pending as the page is torn down (the idempotent push endpoint makes overlapping and re-sent ops harmless) (`86e82ba5`)
- **Words page sort clobber** — the remote→local database swap re-fetched page 1 with a hardcoded `date_desc`, discarding the active sort and scroll position; the swap now only re-fetches while the page has nothing to show (offline cold start) and preserves the live sort (`8c59d557`)
- **iOS init-failure pool wipe** — upstream `opfs-sahpool` deletes the entire pool directory whenever `installOpfsSAHPoolVfs` fails (default `preserveOnInitFailure=false`), and iOS reloads the page on network changes while the previous instance may still hold its sync access handles — a routine airplane-mode toggle could therefore erase every local database; the install now preserves the pool on failure (`forceReinitIfPreviouslyFailed` lets the next boot retry) and degrades to the IndexedDB engine or server mode instead (`0eb73e90`)
- **iOS short-read database truncation** — iOS Safari's `SyncAccessHandle.read()` can return 0 bytes for a valid header, which upstream `getAssociatedPath` misreads as a bad digest and answers by truncating the database file away; the vendored `sqlite3.mjs` is now patched at copy time so a short read of a non-empty pool file fails the init (falling back to IndexedDB) instead of destroying the file, with a drift check that fails the build if upstream layout changes (`bb73df4c`)

## [0.8.0] - 2026-11-11

### Added
- **UUID backfill migration** — `ensureSchema` now assigns v4 UUIDs to legacy `words` / `review_history` rows that predate the uuid columns (idempotent `UPDATE … WHERE uuid IS NULL`, one atomic batch); `bun run migrate` converges local SQLite and Turso. Fixes sync pull returning nothing for pre-sync data (`8f4218fe`)
- **Words page stability** — Infinite scroll got a visible "Load More" fallback button and a properly sized scroll sentinel; the remote→local database transition now swaps data silently (request-sequence guard prevents out-of-order responses from blanking the grid) (`315deceb`)
- **Unit test relocation** — All `*.test.ts` files consolidated under `tests/unit/` mirroring `lib/` structure; `tsconfig` excludes them from the app build (`6aac86b9`)

### Changed
- **Proxy-aware dev tooling** — `dev` / `build` / `start` / `migrate` / backfill scripts run with `NODE_USE_ENV_PROXY=1` so Node's fetch honours `HTTP_PROXY`/`HTTPS_PROXY` in proxied environments (no-op where no proxy vars are set, e.g. Vercel) (`315deceb`)

### Fixed
- **PWA install prompt** — Eliminated render-time `setTimeout(setState)`; hint state is only scheduled from effects, silencing the "state update on a component that hasn't mounted yet" console error
- **Local database resilience** — OPFS availability probed via `installOpfsSAHPoolVfs` (release builds strip `sqlite3.opfs`); wa-sqlite IndexedDB engine skipped with a clear message when the Web Locks API is unavailable (private browsing); fatal storage errors (disk I/O, corruption, quota) tear down the local handle and fall back to the server API instead of failing every read
- **Sync bootstrap ordering** — The first pull runs before the local database is published to components, so the words/review pages never render an empty offline file; `saveWord` triggers an immediate sync
- **Sync server IDs** — `serverId` flows through pull/merge and backfills existing rows, fixing `FOREIGN KEY constraint failed` and duplicate-key warnings on queued ops

## [0.7.1] - 2026-11-10

### Added
- **Release automation script** (`scripts/release.ts`) — Auto-bump version with `--patch`, `--minor`, `--major` flags, explicit version support, dry-run preview, updates CHANGELOG.md and package.json, creates annotated git tags and GitHub Releases
- **License compliance documentation** — Added `LICENSES.md` with full third-party license audit; README links to it for LGPL-3.0-or-later (`sharp`) transparency

### Changed
- **Build config** — Excluded `scripts/` from TypeScript compilation to avoid Bun API type errors in release script

### Fixed
- **TypeScript build** — Release script no longer blocks production type-check

## [0.7.0] - 2026-11-10

### Added
- **Review session progress fix** — Top bar now shows page counter (`Card X / Y`) matching pagination, progress percentage calculates from current page position, card title retains session-based counter
- **Explicit schema migrations** — `bun run migrate` applies idempotent migrations (one inspect + one atomic batch) for both local SQLite and Turso; local mode still auto-converges on dev
- **Region colocation** — Vercel functions pinned to `sin1` (Singapore) to colocate with Turso (`aws-ap-southeast-1`), dropping per-query latency from ~250 ms to single-digit ms
- **Single-query stats** — `getReviewStats` now computes due/total/new in one query with subqueries (was 3 round trips)

### Changed
- Schema migration moved out of cold-start path: `lib/db/init.ts` is now a thin singleton; Turso mode pays zero DB round trips on cold start
- DB adapter split: `lib/db/schema.ts` (DDL + `ensureSchema`), `lib/db/adapter.ts` (backends + `createAdapter`), lazy `better-sqlite3` import so Turso builds never bundle native module
- `vercel.json` function region pinned to `sin1`

### Fixed
- Cold-start latency spikes (5.9–8.6 s → tens of ms) caused by 19 sequential schema DDL/PRAGMA round trips across the Pacific

---

## [0.6.0] - 2026-11-07

### Added
- **Switchable SRS algorithm** — Per-user choice between SM-2 (default) and FSRS via NavBar toggle, persisted in `users.srs_algorithm`
- **FSRS support** — Powered by `ts-fsrs` v6 with day-granular scheduling (short-term steps disabled); state stored in new `reviews` columns (`stability`, `difficulty`, `fsrs_state`, `lapses`, `reps`)
- **Interval preview** — Rating buttons show server-computed intervals (`GET /api/reviews?action=intervals`) for the active algorithm
- **Algorithm-aware history** — `review_history` records algorithm per entry + before/after FSRS snapshot; history table renders `S …/D …` memory state for FSRS rows

### Changed
- Non-destructive switching: first FSRS review seeds from SM-2 state (interval → stability @ 0.9 retention, ease factor → difficulty via fsrs4anki conversion); switching back resumes frozen SM-2 columns
- Mobile rating menu replaced native `<select>` with segmented control (fixes dropdown mispositioning)
- Startup migration adds all FSRS columns idempotently on both backends

---

## [0.5.0] - 2026-11-06

### Added
- **Fast page navigation** — NavBar rendered from route-group layouts (`(public)` / `(app)`), persists across client-side navigations without remount
- **Auth caching** — 5-minute `vocleap_session_cache` cookie; `getCurrentUser()` serves cached user before querying sessions table

### Changed
- Removed per-navigation `/api/auth/me` fetch from NavBar (was double auth check on every route change)
- Public pages (home, dictionary, login, signup) moved into `(public)` route group with shared layout; protected pages stay in `(app)`

### Fixed
- `getCurrentUser()` keeps `await connection()` — session expiry checks must render at request time to avoid `blocking-prerender-current-time`

---

## [0.4.0] - 2026-11-05

### Added
- **Phonetic display on Words page** — Each card shows phonetic under the word; bare Google Translate phonetics wrapped as `/…/`, Wiktionary phonetics shown as-is
- **Review history pagination** — `GET /api/reviews?action=history` accepts `limit`/`offset`, returns `{ history, total, limit, offset, hasMore }`; infinite scroll loads 30 entries at a time
- **Words sorting** — `GET /api/words` accepts `sort=date_desc|date_asc|alpha_asc|alpha_desc`; Words page has Sort by control with custom dropdown (keyboard accessible, mobile-friendly)
- **Review interval preview** — Rating buttons show scheduled interval before commit; card footer shows `Last interval` instead of misleading `Next review in`
- **E2E coverage** — Phonetic display, history paging, words sorting

### Changed
- `review_history(reviewed_at DESC, id DESC)` index for stable paging when rows share timestamp
- `formatInterval()` pluralisation fixed (`1 week`, `1 month`, `1 year`)

---

## [0.3.0] - 2026-11-04

### Added
- **Review queue semantics** — `GET /api/reviews?action=all` now applies same filter as `review`/`new` (due only / never-reviewed only); queue loads for current mode, synced positions only restore ordering
- **Resume position by reviewed count** — "Card X of Y" stays correct when reviewed words drop out of queue
- **Session completion resets progress** — Clearing review state also clears session meta; finished sessions reset instead of inheriting stale count

### Fixed
- Merged positions now respect position `0`
- Completed cards no longer re-queued on reload
- Synced positions rebased to current queue (payload bounded by session size)

---

## [0.2.0] - 2026-11-03

### Added
- **Multi-user accounts** — Email/password with scrypt-hashed passwords, HttpOnly/SameSite=Lax session cookies stored as SHA-256 hashes
- **Auth endpoints** — `/login`, `/signup`, `/api/auth/{signup,login,logout,me}`; NavBar shows signed-in email + sign-out
- **Data isolation** — `words.user_id` with `UNIQUE(user_id, word)`; `reviews` and `review_history` isolated via words join
- **Protected routes** — `/review`, `/words`, `/review-history` and words/reviews APIs require session; `/dictionary` stays public (prompts sign-in on save)
- **Migration tooling** — `bun run migrate:multiuser` (idempotent, rebuilds `words` atomically), `bun run claim-owner` for manual recovery; first `OWNER_EMAIL` account claims pre-existing data
- **Playwright isolation** — Tests run on dedicated port + test database; auth/isolation E2E coverage

### Fixed
- Sign-in no longer fails when browser autofills before hydration (uncontrolled inputs + FormData submission)
- Successful auth performs full navigation to `next`, guaranteeing fresh session cookie seen by proxy/layout
- Signed-in visitors to `/login` or `/signup` redirected to `next` (default `/review`)
- `POST /api/review-state` batches positions into one multi-row UPSERT (50-word sync: ~5.7 s → ~200 ms)
- Centralised `safeNext()` validation + `SESSION_COOKIE` constant

---

## [0.1.0] - 2026-11-02

### Added
- **Dual SQLite backend** — `DB_MODE=local` (better-sqlite3) or `turso` (@libsql/client) via unified async `DatabaseAdapter`; Turso URL defaults to `libsql://your-database-your-org.turso.io`
- **Wiktionary dictionary** — Multilingual lookup (EN, ZH, JA, KO, FR, DE, ES, RU) at `/dictionary` with translations, definitions, examples, phonetics
- **SM-2 spaced repetition** — Save words, review at `/review` with Again/Hard/Good/Easy ratings
- **Next.js PWA** — Service worker, offline support, install prompt via `next-pwa`
- **Full API layer** — REST endpoints for translate, words, reviews
- **Component library** — Button, Input, Select, Card primitives
- **Complete navigation** — Dictionary, Review, Words, History pages
- **Offline functionality** — Works without network via service worker caching
- **Import from Google Translate** — Tab-separated, JSON, or colon-separated formats
- **E2E tests** — Playwright specs for dictionary, review, auth flows

### Changed
- Translation source: Google Translate API → Wiktionary API with retry logic (3 attempts, exponential backoff)
- Words page: fixed `JSON.parse()` on `definitions`, added "← Home" link
- Shared `NavBar` component across all pages with consistent heading styling

### Fixed
- TypeScript build errors on Vercel (typed row interfaces, `InValue[]` args, `bigint` → `number` coercion, ambient `next-pwa` types)
- `@types/better-sqlite3` added as devDependency
- `themeColor` moved from `metadata` to `viewport` export, eliminated build warnings

---

## [0.0.5] - 2026-11-02

### Added
- **Review history page** — `/review-history` shows full SM-2 history: word, translation, rating, ease factor change, interval, repetitions, reviewed at
- **History API** — `GET /api/reviews?action=history` returns all history joined with word/translation via `getAllReviewHistory()`
- **NavBar "History" item** — Vocleap logo now links to `/`

### Fixed
- `GET /api/reviews?action=history&wordId=X` route ordering (history branch now reachable before generic wordId branch)
- Review submission: `getReview()` maps snake_case DB columns (`word_id`, `ease_factor`, …) to camelCase
- Keyboard shortcuts on `/review`: Space toggles Show Answer; 1–4 rate Again/Hard/Good/Easy when answer shown
- `/api/reviews?action=review` endpoint handling
- Auto-switch logic: removed premature `sessionComplete=true` when switching review → new words

---

## [0.0.4] - 2026-11-02

### Fixed
- **New words queue** — Saving/importing no longer creates placeholder `reviews` row; `stats.newWords` now correct, never-reviewed words no longer counted as due
- `GET /api/reviews?action=all&mode=new` includes never-reviewed words for cross-device restore
- `stats.total` counts saved words (not review rows)
- Review page decrements `newWords` immediately after rating in New Words mode
- `bun run reset:unreviewed` deletes placeholder review rows (`last_reviewed IS NULL`, no history) from earlier versions
- Cross-device sync E2E tests updated for new-word queue semantics

---

## [0.0.3] - 2026-11-02

### Added
- **Sign-in redirect** — Signed-out visits to protected routes redirect to `/login?next=<path>`; signing in returns to requested page
- **Optimistic auth gate** — `proxy.ts` + protected layout server-side validation
- **E2E coverage** — Redirect after sign-in

### Fixed
- `/signup` honours `next`; login/signup switch links preserve destination

---

## [0.0.2] - 2024-11-02

### Added
- Initial Vocleap Next.js PWA release
- Wiktionary dictionary lookup with multilingual support
- SM-2 spaced repetition review system
- SQLite storage with better-sqlite3
- PWA with service worker, offline support, install prompt
- Full REST API layer (translate, words, reviews)
- Component library (Button, Input, Select, Card)
- Complete navigation (Dictionary, Review, Words pages)
- Offline-first design with IndexedDB fallback
- Responsive design with dark mode
- Playwright E2E test configuration
- Import from Google Translate (tab-separated, JSON, colon-separated)

---

## Legend

| Type | Emoji | Description |
|------|-------|-------------|
| Added | ✨ | New features |
| Changed | 🔄 | Changes in existing functionality |
| Deprecated | ⚠️ | Soon-to-be removed features |
| Removed | 🗑️ | Removed features |
| Fixed | 🐛 | Bug fixes |
| Security | 🔒 | Vulnerability fixes |