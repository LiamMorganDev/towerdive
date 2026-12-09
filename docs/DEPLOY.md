# Deploy & Release

## Branches

- `main` = development. Local checks only (pre-push hook runs typecheck, Biome, Vitest, build).
- `release` = production. Pushing it runs GitHub Actions CI, then deploys / publishes.

## GitHub workflows

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | PR to `release`, push to `release` | pnpm install, Turbo typecheck + Biome + Vitest + build, docker build smoke test, Tauri build check (windows-latest) |
| `deploy-server.yml` | push to `release`, after CI green, only if `apps/api`, `apps/worker`, `apps/web`, `packages/*` changed | build + push images to GHCR, call Vantage webhook → `pull-build-deploy.sh --sha` with health gate + `:previous` rollback |
| `release-desktop.yml` | push to `release`, after CI green, only if `apps/desktop` version is new | Tauri build on windows-latest, sign updater artifacts, publish GitHub Release `desktop-vX.Y.Z` with `latest.json` for the updater |

## Server

- Own Hetzner VPS (isolated from client sites), Docker Compose under `/opt/facecheck`.
- TLS via nginx-proxy-manager at `facecheck.mayzr.online` (web) and `api.facecheck.mayzr.online` (api), Cloudflare in front.
- Containers: `facecheck-api`, `facecheck-worker`, `facecheck-web`, `facecheck-db` (Postgres 17), `facecheck-redis` (Redis 7, `noeviction`, AOF, password), `facecheck-umami` (+ its db, `analytics` profile).
- Drizzle migrations run before the new api container goes live; failure = no deploy.
- PoC: deploy is private/unlisted (no public links, `noindex`) while scraper adapters are active.

## Desktop

- Windows only. Unsigned during PoC (SmartScreen warning); add Azure Trusted Signing before public launch.
- Tauri updater signing key in GitHub Actions secrets.

## Secrets

GitHub Actions secrets + server `.env` only (repo is public). `.env` and `.env.example` stay structurally identical.
