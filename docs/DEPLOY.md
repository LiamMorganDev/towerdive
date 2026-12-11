# Deploy & Release

## Branches

- `main` = development. Local checks only: `.githooks/pre-push` runs `pnpm check` (Biome, typecheck, Vitest, build) when pushing `main`, plus `pnpm --filter desktop check:rust` (cargo fmt check, clippy `-D warnings`, cargo test in `apps/desktop/src-tauri`) when `cargo` is on PATH. `pnpm install` enables it (`core.hooksPath`).
- `release` = production. Pushing it runs GitHub Actions CI, then deploys / publishes.

## GitHub workflows

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | PR to `release`, push to `release` | pnpm install, Turbo typecheck + Biome + Vitest + build, docker build smoke test, Tauri job on windows-latest (`check:rust` then `tauri build --no-bundle`) |
| `deploy-server.yml` | `workflow_run` of CI green on a `release` push, only if `apps/api`, `apps/worker`, `apps/web`, `packages/*`, lockfile or prod compose changed since git tag `server-deployed` (moved after each successful webhook call) | build + push images to GHCR (`ghcr.io/liammorgandev/towerdive-{api,worker,web}:<sha>` + `:latest`), call Vantage webhook (secret `VANTAGE_DEPLOY_WEBHOOK`; skipped with a warning while unset) → `pull-build-deploy.sh --sha` with health gate + `:previous` rollback |
| `release-desktop.yml` | `workflow_run` of CI green on a `release` push, only if `apps/desktop/package.json` version has no `desktop-vX.Y.Z` release | `tauri-action` on windows-latest (NSIS), sign updater artifacts (`tauri.release.conf.json` turns them on), publish GitHub Release `desktop-vX.Y.Z` with `latest.json` for the updater |

## Server

- Own Hetzner VPS (isolated from client sites), Docker Compose under `/opt/towerdive`.
- TLS via nginx-proxy-manager at `towerdive.mayzr.online` (web) and `api.towerdive.mayzr.online` (api), Cloudflare in front.
- Containers: `towerdive-api`, `towerdive-worker`, `towerdive-web`, `towerdive-db` (Postgres 17), `towerdive-redis` (Redis 7, `noeviction`, AOF, password), `towerdive-umami` (+ its db, `analytics` profile).
- Drizzle migrations run before the new api container goes live; failure = no deploy. In `docker-compose.prod.yml` the one-shot `towerdive-migrate` (api image, `node packages/db/src/migrate.ts`) must exit 0 before `towerdive-api` / `towerdive-worker` start.
- PoC: deploy is private/unlisted (no public links, `noindex`) while scraper adapters are active.

## Desktop

- Windows only. Unsigned during PoC (SmartScreen warning); add Azure Trusted Signing before public launch.
- Tauri updater signing key in GitHub Actions secrets `TAURI_SIGNING_PRIVATE_KEY` (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, empty if none). Public key is in `apps/desktop/src-tauri/tauri.conf.json`; updater endpoint `https://github.com/LiamMorganDev/towerdive/releases/latest/download/latest.json`.

## Secrets

GitHub Actions secrets + server `.env` only (repo is public). `.env` and `.env.example` stay structurally identical.

`workflow_run` workflows run from the file on the default branch (`main`), so workflow changes must reach `main` before they take effect on `release`.
