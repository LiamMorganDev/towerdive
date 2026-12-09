# Architecture

## Stack

| Area | Choice |
|---|---|
| Repo | pnpm + Turborepo monorepo, public GitHub repo `facecheck` |
| Runtime / tooling | Node 26 (`.nvmrc`; `.npmrc` `use-node-version` makes pnpm run scripts on it), pnpm, Biome (lint + format), Vitest, TypeScript 7 strict, Vite 8 (Rolldown), React Compiler on (Babel preset via `@rolldown/plugin-babel`) |
| Desktop | Tauri 2 (Rust shell: LCU client, tray, deep links, updater, overlay window) + React 19 UI, Windows only |
| Website | TanStack Start (React 19, Vite, TanStack Router + Query, SSR optional), Nitro Node server output (`.output/server/index.mjs`) |
| Shared UI | `packages/ui`: React 19, Tailwind 4, shadcn/Radix, Motion; region theme tokens |
| API | Hono on Node, Zod validation, Hono RPC typed client used by web + desktop |
| DB | Postgres 17 + Drizzle ORM/migrations (migrations run as a deploy gate) |
| Jobs | BullMQ + Redis 7 (Riot fetches, refreshes, scraping, aggregation, per-region rate limits) |
| Auth | Discord + Google OAuth (arctic), self-issued JWT (jose) |
| Observability | Sentry (api, web, desktop crash reports), self-hosted Umami (web only) |

## Layout

```
apps/
  api/        Hono server: REST/RPC, OAuth, desktop endpoints
  worker/     BullMQ workers: riot fetch + derive, BuildSource adapters, aggregation
  web/        TanStack Start site
  desktop/    Tauri 2 app (src-tauri/ Rust + React UI)
packages/
  shared/     Zod schemas + inferred types (single source for api, web, desktop)
  db/         Drizzle schema + migrations
  ui/         shared React components + themes (design system: DESIGN.md)
  riot/       typed Riot API client + region routing + rate limiter
```

Internal packages export TypeScript source (no package build step). `api` and `worker` run their `.ts` directly with Node 26 type stripping (relative imports carry `.ts`); only `web` and `desktop` have a build.

Schema / types / validation stay in lockstep: Drizzle schema in `packages/db`, Zod in `packages/shared`, changed together.

## Data flow

```
League client ──LCU──▶ desktop ──RPC──▶ api ──▶ Postgres
                                  │        └──▶ BullMQ ──▶ worker ──▶ Riot API
web ─────────────────────RPC──────┘                         └──▶ BuildSource adapters (PoC: u.gg, op.gg)
```

- `BuildSource` interface: `fetch(champion, role, patch) → BuildCandidate[]`. Aggregator merges candidates per champion/role/patch with per-source weights into `merged_builds`. The Riot crawler (public launch) is another `BuildSource`.
- Riot fetch: worker pulls match ids, fetches match + timeline, derives participant rows, discards raw JSON.

## Core tables (sketch)

| Table | Purpose |
|---|---|
| `users`, `oauth_accounts` | facecheck accounts (Discord/Google) |
| `user_settings` | jsonb settings synced across app + site |
| `user_riot_links` | auto-linked via desktop LCU |
| `favourites`, `follows` | saved/followed players |
| `riot_accounts` | puuid, Riot ID, platform, rank snapshot, last refreshed |
| `matches` | match id, platform, queue, patch, start, duration, winning side |
| `match_participants` | per player per match: champion, role, side, win, KDA, CS, gold, damage, vision, items, runes, spells, @10 values, objectives, lane opponent |
| `build_candidates` | raw adapter output (source, champion, role, patch, payload, fetched_at) |
| `merged_builds`, `tier_entries`, `matchups` | aggregated outputs per patch |
| `static_versions` | Data Dragon version / patch map |

Insights and Encounters are queries/materialized views over `match_participants`.

## Desktop ↔ server

- Sign-in: system browser → OAuth → `facecheck://auth?token=…` deep link → Windows Credential Manager.
- After each game (LCU `EndOfGame`), desktop calls `POST /desktop/refresh` with the client's puuid; api enqueues a refresh and auto-links the puuid to the user.
- All Riot API calls are server-side; the desktop never holds a Riot key.
