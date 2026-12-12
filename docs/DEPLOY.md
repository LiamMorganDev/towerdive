# Deploy & Release

## Branches

- `main` = development. Local checks only: `.githooks/pre-push` runs `pnpm check` (Biome, typecheck, Vitest, build) when pushing `main`, plus `pnpm --filter desktop check:rust` (cargo fmt check, clippy `-D warnings`, cargo test in `apps/desktop/src-tauri`) when `cargo` is on PATH. `pnpm install` enables it (`core.hooksPath`).
- `release` = production. Pushing it runs GitHub Actions CI, then deploys / publishes.

## Releasing

The only way to ship. "Release" (from the user) means run all of these, in order:

1. **Clean `main`.** Everything merged, `git status` clean, `main` == `origin/main`.
2. **Gate.** `pnpm check` and `pnpm --filter desktop check:rust` both pass.
3. **Desktop version.** If anything under `apps/desktop/` or a package it uses (`packages/client`, `shared`, `ui`) changed since the last `desktop-v*` release, bump `version` in `apps/desktop/package.json` (semver: patch = fixes, minor = features). No bump = no new installer and no auto-update. `tauri.conf.json` reads this version; don't set it anywhere else.
4. **Commit + push `main`.** `release: desktop vX.Y.Z` (or `release: server` when only the server ships). The pre-push hook re-runs the gate.
5. **Push `release`.** `git push origin main:release` (fast-forward only; never force).
6. **Watch.** `gh run list --branch release` → CI, then `deploy-server.yml` (if server code changed since tag `server-deployed`) and `release-desktop.yml` (if the version is new). On a red run, fix on `main` and repeat from step 2.
7. **Verify.** Desktop: `gh release view desktop-vX.Y.Z` lists the `*-setup.exe`, its `.sig` and `latest.json`, and `latest.json`'s `version` is `X.Y.Z` (installed apps update on their next launch). Server: `https://api.towerdive.mayzr.online/health` is up and the `server-deployed` tag points at the release sha.
8. **Report** what shipped (server / desktop version) and any step that was skipped.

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
- Tauri updater signing key in GitHub Actions secrets `TAURI_SIGNING_PRIVATE_KEY` (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; leave unset when the key has no password, GitHub refuses empty secrets). Public key is in `apps/desktop/src-tauri/tauri.conf.json`; updater endpoint `https://github.com/LiamMorganDev/towerdive/releases/latest/download/latest.json`. The app checks it on each fresh launch (release builds only) and installs silently.
- `release-desktop.yml` bakes `VITE_API_URL=https://api.towerdive.mayzr.online` into the bundle (unset → `http://localhost:3000`). Local installer: `pnpm --filter desktop tauri build` (output in `apps/desktop/src-tauri/target/release/bundle/nsis/`).

## Secrets

GitHub Actions secrets + server `.env` only (repo is public). `.env` and `.env.example` stay structurally identical.

Accounts (server `.env`, `# ─── Auth ───`): `AUTH_JWT_SECRET` (32+ random bytes, e.g. `openssl rand -base64 48`; **the api refuses to start without it**; changing it signs everyone out), `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (a provider with an empty pair is off), `PUBLIC_API_URL` (`https://api.towerdive.mayzr.online`), `WEB_URL` (`https://towerdive.mayzr.online`), `COOKIE_DOMAIN` (`.towerdive.mayzr.online`, shared by web + api). Register the OAuth redirect URIs `{PUBLIC_API_URL}/auth/discord/callback` and `{PUBLIC_API_URL}/auth/google/callback` in each provider console.

`workflow_run` workflows run from the file on the default branch (`main`), so workflow changes must reach `main` before they take effect on `release`.
