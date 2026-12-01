# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

This repo is **pnpm-only** (`pnpm-lock.yaml`; add deps with `corepack pnpm@10`) and **ESM** (`"type": "module"`, which Payload's CLI requires).

```bash
pnpm install
pnpm dev            # Turbopack dev server on :3000
pnpm build          # runs pending Payload migrations, then next build --webpack
pnpm start          # serve the production build
pnpm lint           # eslint . --max-warnings 0
pnpm lint:fix       # eslint . --fix
pnpm typecheck      # tsc --noEmit  (the webpack build also type-checks)
pnpm generate:types # regenerate src/payload-types.ts after changing the Payload schema
pnpm generate:importmap  # regenerate the admin import map after adding admin components
pnpm migrate:create <name>  # write a migration for a Payload schema change (commit it)
pnpm test           # vitest: integration + fast-check fuzz suites (needs local Redis; see below)
pnpm agent help     # CLI for the agent API
```

- **A local `pnpm build` writes `public/sw.js`.** If a browser still has a service worker registered for localhost:3000 from an earlier `pnpm start`, that file makes it take over the dev page and reload in a loop. `predev` deletes it; if you start `next dev` directly, delete `public/sw.js` yourself.
- **Production builds use webpack, dev uses Turbopack.** The Next 16 default Turbopack _production_ build panics for this project (`Dependency tracking is disabled…`), so `build` pins `--webpack`. Don't switch it back.
- **The app builds and runs with zero environment variables.** Every var in `src/env.ts` (typed via `@t3-oss/env-nextjs`) is optional; features degrade gracefully. Without creds the blog shows empty states, `/speaking` and collections serve committed JSON seeds, and admin is read-only. See `.env.sample` for the annotated list.
- **Payload schema changes ship as migrations.** `push` is off because local dev and production share one Neon database: change a collection, then `pnpm migrate:create <name>`, `pnpm generate:types`, and commit all three. `pnpm build` (`scripts/cms-migrate.mjs`) applies pending migrations before `next build` on every deploy and skips when `DATABASE_URL`/`PAYLOAD_SECRET` are unset.
- **Run TypeScript scripts that need Payload with `node scripts/run-ts.mjs <file>`**, not `payload run`, which drops flags such as `--dry-run`. In such scripts pass a **new** `context` object to every Local API call: the Blob storage plugin keeps per-upload state on it, and a shared object silently skipped uploads.
- **Tests need a local Redis behind an Upstash-compatible proxy** on `127.0.0.1:8079` (setup in `docs/agent-api.md`). `test/setup.ts` refuses any non-local URL because the suites `FLUSHDB`. Verify changes with `pnpm test` + `pnpm typecheck` + `pnpm build`.

### Seeding the data store

```bash
pnpm seed-talks                        # push data/talks.seed.json into Upstash
pnpm seed-collections                  # push all collection seeds
pnpm seed-collections recommendations  # push only one collection (won't clobber others)
```

These no-op with a message when Upstash isn't configured.

## Architecture

Next.js 16 App Router · React 19 · TypeScript · Tailwind v4 · shadcn-style Radix primitives. A marketing/portfolio site plus a session-gated `/admin` dashboard. Read `docs/design-system.md` before changing visuals; every public page goes through `SiteShell`.

### Content stores and the seed-as-fallback pattern

Content lives in **Upstash Redis** (talks, collections, about) and **Payload CMS** on **Neon Postgres** (blog; see below). The key pattern to understand before touching any data path (`src/lib/talks/store.ts`, `src/lib/collections/store.ts`, `src/lib/about/`):

- The committed `data/*.seed.json` files serve **three roles at once**: the no-credentials fallback (local dev / credential-less builds), the canonical data the `seed-*` scripts push into Redis, and the source-of-truth checked into git.
- A store with credentials that fails to read **throws in production** (`failReadInProduction`) instead of serving the seed: that result would be cached until the next write, while a failed revalidation keeps the last good page up and retries (right after a save, which expires the cache at once, the page errors until the store is back). Outside production it falls back to the seed.
- Reads go through `unstable_cache` with a **tag** (e.g. `TALKS_TAG`). Admin write actions call `updateTag`/`revalidateTag`, so Redis is queried only on a cache miss, not per request.
- **Every write is Zod-validated at the store boundary** (`talkSchema.parse(...)` in `upsertTalk`, mirrored in collections) — invalid data never reaches Redis. Reads use `safeParse` and log-and-drop corrupt items rather than throwing.
- **Every write is revisioned** (`src/lib/content/revisions.ts`): one Lua script checks preconditions (exists / not exists / expected revision / freeze / last-record) and writes the record, its `rev:` counter, `meta:` (who/when), `hist:` (previous versions) and the `content:audit` log atomically. Admin forms carry the revision they were opened at (hidden `rev` field) and read edit data uncached (`get*ForEdit`), so admin and agent writes can't silently overwrite each other. Don't write content keys with a plain `redis.set`; scripts that must (the seed scripts) also `INCR rev:<key>` so holders of the old revision get a conflict.
- The homepage's Experience and summary come from the resume's YAML release (`getResumeProfile`); `data/resume.seed.json` is the snapshot it falls back to, so refresh it when the resume changes materially.
- Legacy records are normalized forward in code (e.g. `normalizeLegacy` maps the old `needsReview` boolean onto the `status` draft/published field) instead of via data migrations.

### Blog: Payload CMS

The blog is edited in Payload at **`/cms`** (admin route; REST API at `/api/*` for anything the site's own `src/app/api` routes don't claim). Config: `src/payload.config.ts`; collections, globals, editor, blocks and hooks in `src/payload/`.

- **Database:** Neon Postgres from the Vercel Marketplace (`DATABASE_URL`), shared by local dev and production. **Files:** Vercel Blob under the `blog/` prefix, served straight from the Blob CDN (`disablePayloadAccessControl`); browser uploads go directly to Blob (`clientUploads`).
- **Sign-in:** no CMS password. `src/payload/auth/site-session-strategy.ts` accepts the site's `/admin` session cookie (local strategy disabled), so `/admin/login` covers both; `src/proxy.ts` gates `/cms/*` too.
- **Editor:** Lexical with Payload's full default feature set plus fixed toolbar, tables, and blocks (code, embed/HTML, callout) in `src/payload/editor.ts` / `blocks.ts`. Posts have drafts with autosave and **Live Preview**: `/api/draft-mode/enable` checks the CMS user, enables draft mode, and `/blog/[slug]` renders the latest draft with `RefreshRouteOnSave`.
- **Reads:** `src/lib/blog/posts.ts` (published reads cached under `BLOG_TAG`, expired by the collections' `afterChange`/`afterDelete` hooks; drafts read uncached; same throw-in-production rule as the stores). Rendering: `src/app/(site)/blog/rich-text.tsx` maps Lexical nodes onto the blog's existing typography.
- **Upload workaround:** `src/payload/plugins/unique-client-upload-names.ts` renames a browser upload whose filename is already taken. Without it, `@payloadcms/storage-vercel-blob` 3.94 "overwrites" `blog/<name>` (breaking the new image and replacing an imported one). Drop it once upstream stops matching names without the `_objectKey` folder.
- **History:** imported from Sanity by `scripts/migrate-sanity-to-payload.ts` (read-only on Sanity, idempotent via `sanityId`). The Sanity project and its Vercel env vars are intentionally left in place.

### Registry-driven collections

`src/lib/collections/registry.ts` defines every admin-managed section (research, selected work, projects, recommendations, gallery, awards, certifications) declaratively. Awards and selected work stay editable but no public page shows them. **Adding a new section = one `CollectionConfig` entry** (Zod schema + form `fields` + `sort` + `summary`); the generic list UI, form UI, and store all read from the registry. `reorderable: true` turns the admin list into a dnd-kit drag-to-reorder list (used for collections sorted by `order`; the `order` field is rewritten on drop and dropped from the form).

### Auth

`jose`-signed JWT in an HTTP-only cookie. `src/proxy.ts` gates `/admin/*` (letting `/admin/login` through) and `/cms/*`, redirecting unauthenticated requests to login with a `?next` back-link. Auth helpers live in `src/lib/auth.ts` / `session.ts`. Login is brute-force rate-limited (`src/lib/ratelimit.ts`, Upstash Ratelimit) and can email sign-in/lockout alerts via Resend (`src/lib/notify.ts`).

### Agent API

`/api/agent/v1/[[...path]]` (logic in `src/lib/agent/`) lets AI agents edit talks, collections, and About with scoped bearer tokens (`AGENT_TOKENS`, SHA-256 hashes only). `write` tokens can only touch content that is not live (agent-created talks are drafts, items hidden); anything live needs `publish`. Input is stricter than the store schemas (`schemas.ts`/`guards.ts`: safe URLs, image hosts from `src/lib/image-hosts.ts`, markdown limits). `/admin/agents` shows the audit log, a freeze switch, and revert. `scripts/agent.mjs` (`pnpm agent`) is the HTTP-only CLI. Full docs: `docs/agent-api.md`. To change site content when asked, use the `site-content` skill (`.claude/skills/site-content`), which drives `pnpm agent` with the `claude` token from `.env.local`.

### AI "Draft from slides"

`/admin` can turn a Google Slides / public PDF link into a filled-in talk draft. Server actions in `src/app/(site)/admin/talk-ai-actions.ts`; logic in `src/lib/talks/{ai-draft,drafters,draft-schema}.ts` using the Vercel AI SDK + Mistral (`@ai-sdk/mistral`, model must support PDF document understanding). The deck fetch is SSRF-guarded and the action is rate-limited.

### Layout

```
src/
  app/
    (site)/              # the site's root layout and every page (URLs unchanged by the group)
      page.tsx about/ gallery/ privacy/ resume/ offline/
      speaking/          # /speaking + /speaking/[slug] — one entry per deck, by year; draft/published status
      blog/              # Payload-backed blog (rich-text.tsx renders Lexical)
      admin/             # dashboard; *-actions.ts server actions (talks, auth, collections, talk-ai)
    (payload)/           # Payload's own root layout: admin at /cms, REST at /api/[...slug]
    api/admin/{upload,media}   # Blob upload + media library (session-gated)
    api/draft-mode/enable      # Live Preview entry (CMS user → draft mode)
    global-not-found.tsx # 404 for unmatched URLs (two root layouts, so no shared one)
    sitemap.ts robots.ts manifest.json sw.ts
  payload/               # CMS collections, globals, editor, blocks, hooks, auth strategy
  payload.config.ts payload-types.ts migrations/
  lib/                   # talks/ collections/ about/ blog/ + auth, session, ratelimit, blob, notify, redis, seo, logger
  proxy.ts env.ts
data/                    # JSON seeds (canonical + fallback)
scripts/                 # seed-*, cms-migrate, run-ts, migrate-sanity-to-payload, migrate-images-to-blob
```

Images live in **Vercel Blob**: site media under `media/` (public store required; uploads are magic-byte-validated), blog media under `blog/` (managed by Payload).

## Conventions

- **Conventional Commits with lowercase subjects**, enforced by commitlint via a husky `commit-msg` hook. `lint-staged` runs `eslint --fix` + Prettier on staged files on commit.
- `src/payload-types.ts`, `src/app/(payload)/cms/importMap.js`, `src/migrations/*` (committed) and `public/sw.js` / `public/swe-worker-*.js` (git-ignored) are **generated** — don't hand-edit; they're excluded from ESLint.
- PWA offline support via Serwist (`src/app/sw.ts` → generated worker, `/offline` fallback).
