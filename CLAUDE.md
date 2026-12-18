# towerdive — CLAUDE.md

League of Legends stats platform: Windows desktop app + website + one self-hosted server.

## Docs are the source of truth

- [docs/SPEC.md](docs/SPEC.md) (product), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (stack, layout, data), [docs/DEPLOY.md](docs/DEPLOY.md) (branches, CI, server, desktop releases), [docs/BUILD_SOURCES.md](docs/BUILD_SOURCES.md) + [docs/PROFILE_SOURCES.md](docs/PROFILE_SOURCES.md) (PoC scraper endpoints, payload shapes, profile merge rules), [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) (where each data domain comes from, primary source, status).
- UI: [DESIGN.md](DESIGN.md) (tokens + global rules), [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md) (per-screen rules; read only the screen you touch).
- Before a change, read the sections that cover it (grep the headings; don't read whole files). A change to documented behaviour updates the doc in the same commit.
- Stack decisions are made; don't swap libraries without the user agreeing first.

## Stack

pnpm + Turborepo, Node 26 (`.nvmrc`; pnpm downloads it for scripts via `devEngines`), TypeScript strict (TS 7), Biome, Vitest.

| Path              | What                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `apps/api`        | Hono on Node. Runs `.ts` directly (Node type stripping, no build step). Exports `AppType` for the Hono RPC client. |
| `apps/worker`     | BullMQ + ioredis. Same no-build runtime as api.                                                                    |
| `apps/web`        | TanStack Start (React 19, React Compiler, Tailwind 4), Nitro Node server at `.output/server/index.mjs`.            |
| `apps/desktop`    | Tauri 2 (`src-tauri/`) + React 19 + Vite. Windows only. Package name `desktop`.                                    |
| `packages/shared` | Zod schemas + inferred types.                                                                                      |
| `packages/client` | Browser-safe data layer (`createClient({ apiUrl })`): api calls + Data Dragon shaping for web server fns and desktop. |
| `packages/db`     | Drizzle schema + migrations (`drizzle/`), `src/migrate.ts` = deploy gate.                                          |
| `packages/ui`     | Shared React components (shadcn base, `components.json`) + Tailwind theme (`@towerdive/ui/styles.css`).            |
| `packages/riot`   | Typed Riot API client (server only).                                                                               |

Internal packages export TypeScript source (`exports: ./src/index.ts`); no package build step. Relative imports use `.ts` extensions (Node runs them as-is).

## Commands

```sh
pnpm install                    # also sets core.hooksPath → .githooks
pnpm check                      # lint + typecheck + test + build (the gate)
pnpm typecheck | lint | test | build | format
docker compose up -d            # dev postgres 17 + redis 7 (reads .env)
pnpm --filter @towerdive/api dev
pnpm --filter @towerdive/worker dev
pnpm --filter @towerdive/web dev       # :3001
pnpm --filter desktop tauri dev
pnpm --filter desktop check:rust      # cargo fmt/clippy/test (not in pnpm check; pre-push + CI run it)
pnpm --filter @towerdive/db db:generate   # after schema changes
pnpm --filter @towerdive/db db:migrate
docker compose -f docker-compose.prod.yml build
```

Start Docker with `pwsh -File ~/.claude/scripts/docker-up.ps1`.

## Branches

- `main` = development. `.githooks/pre-push` runs `pnpm check` when pushing `main`. No GitHub Actions on `main`.
- `release` = production. Pushing it runs `ci.yml` (its `docker` job pushes the server images as `:<sha>`); on green, `release-desktop.yml` (only if `apps/desktop/package.json` version has no `desktop-vX.Y.Z` release). Vantage deploys the server to `/opt/towerdive` on `192.168.0.121` once every run on the commit is green ([docs/DEPLOY.md § Server](docs/DEPLOY.md#server)).
- Never push `release` without the user asking. When they ask to release, follow [docs/DEPLOY.md § Releasing](docs/DEPLOY.md#releasing) step by step (incl. the desktop version bump); no shortcuts.

## Rules

- **Schema / types / validation lockstep.** Drizzle schema (`packages/db`) and Zod schemas (`packages/shared`) change together, plus a generated migration. Never partially.
- **`.env` / `.env.example` structurally identical.** New vars go under a `# ─── Section ───` header with a comment; same order in both files.
- **Riot policy gate (SPEC §5).** Check every feature against Riot's policies before it ships; disallowed features are cut or reshaped. Never read game memory. Show the "isn't endorsed by Riot Games" disclaimer on site and app.
- **Riot calls are server-side only**, through BullMQ; the desktop never holds a Riot key.
- **New setting → ask the user its default** (AskUserQuestion) before building it; record it in `SETTINGS_DEFAULTS` (`packages/ui/src/settings/sync.ts`). Changing existing users' values needs a `DEFAULTS_VERSION` bump, only when the user asks.
- **Storage: derived rows only.** Don't persist raw match JSON / timelines.

## Scraper PoC rules (SPEC §2)

1. Scrapers live only behind the `BuildSource` / `ProfileSource` adapter interfaces (one adapter per site), so the Riot crawler / API is added as more adapters. Profiles: Riot API first (primary per field), scrapers fill its gaps (PoC only; see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)).
2. They run only on a private/unlisted deploy (`noindex`, no public links).
3. For now the Riot crawler supplements the builds / tier scrapers (crawler primary at ≥ 200 games), and the Riot API is primary for profiles; they must be switched off **before** any public launch or production-key application; scraped data never appears in the key application.
4. All six sites in the PoC from the start: u.gg, op.gg, Blitz, lolalytics, deeplol, xdx.gg.
