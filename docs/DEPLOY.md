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
6. **Watch.** `gh run list --branch release` → CI (its `docker` job pushes the server images), then `release-desktop.yml` (if the version is new). On a red run, fix on `main` and repeat from step 2. Vantage deploys the server only once every run on the commit is green, so a red desktop release also holds the server back.
7. **Verify.** Desktop: `gh release view desktop-vX.Y.Z` lists the `*-setup.exe`, its `.sig` and `latest.json`, and `latest.json`'s `version` is `X.Y.Z` (installed apps update on their next launch). Server: Vantage's Deploy tab shows the release sha *Deployed*, `https://towerdive.mayzr.online/api/health` is up, and `ssh root@192.168.0.121 cat /opt/towerdive/deploy/logs/last-deployed-hash` is the release sha.
8. **Report** what shipped (server / desktop version) and any step that was skipped.

## GitHub workflows

| Workflow | Trigger | Does |
|---|---|---|
| `ci.yml` | PR to `release`, push to `release` | pnpm install, Turbo typecheck + Biome + Vitest + build; `docker` job builds the prod images, boots the prod stack (`up --wait`, curls api + web) and, on a `release` push only, pushes exactly those images as `ghcr.io/liammorgandev/towerdive-{api,worker,web}:<sha>` (public packages); Tauri job on windows-latest (`check:rust` then `tauri build --no-bundle`) |
| `release-desktop.yml` | `workflow_run` of CI green on a `release` push, only if `apps/desktop/package.json` version has no `desktop-vX.Y.Z` release | `scripts/build-installer.mjs --sign` on windows-latest: builds `towerdive.exe`, embeds it in the custom setup wizard (`apps/desktop/src-installer`), signs it for the updater and writes `latest.json`; `gh release create` publishes GitHub Release `desktop-vX.Y.Z` |

## Server

Home VM `vm-docker` (`192.168.0.121`, Debian 12, Docker 28, shared with other apps), SSH `root` with key `~/.ssh/id_ed25519_towerdive` (alias `towerdive-vm` in `~/.ssh/config`). The server has **no repo clone and builds nothing**: it runs the images CI tested.

```
/opt/towerdive/
  deploy/   docker-compose.prod.yml, scripts/pull-build-deploy.sh (both from the api image's /deploy bundle),
            .env (server only), logs/ (deploy + docker logs, last-deployed-hash)
  data/     db/ (Postgres 17), redis/, umami-db/ (bind mounts, ../data from the compose file)
```

- Containers (compose project `towerdive`): `towerdive-api` (host `:3020`), `towerdive-web` (host `:3021`), `towerdive-worker`, `towerdive-db` (Postgres 17), `towerdive-redis` (Redis 7, `noeviction`, AOF, password), one-shot `towerdive-migrate`, `towerdive-umami` (+ its db, `analytics` profile). Postgres and Redis publish no host port.
- Drizzle migrations run before the new api goes live: `towerdive-migrate` (api image, `node packages/db/src/migrate.ts`) must exit 0 before `towerdive-api` / `towerdive-worker` start, so a failed migration fails the deploy.
- PoC: deploy is private/unlisted (no public links, `noindex`) while scraper adapters are active.

### Edge (Cloudflare → nginx-proxy-manager)

One hostname, `towerdive.mayzr.online` (Cloudflare proxied; its free cert covers one level of `*.mayzr.online`, so no `api.towerdive.*`). nginx-proxy-manager (on another host) has one proxy host for it:

- **Details:** forward `http` → `192.168.0.121` : `3021` (web), Websockets on, Block common exploits on.
- **SSL:** the `*.mayzr.online` cert the other sites use, Force SSL.
- **Advanced** (the api under `/api`, prefix stripped, so the api sees `/health`, `/auth/...`):

  ```nginx
  location /api/ {
    proxy_pass http://192.168.0.121:3020/;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

So `PUBLIC_API_URL=https://towerdive.mayzr.online/api`, `WEB_URL=https://towerdive.mayzr.online`, `COOKIE_DOMAIN` empty (web + api share one host, host-only cookie), desktop `VITE_API_URL=https://towerdive.mayzr.online/api`.

### Vantage

Vantage (`https://vantage.mayzr.online`) deploys from GitHub webhooks: repo webhook `https://vantage.mayzr.online/api/github/webhook` (JSON, Pushes + Workflow runs, Vantage's secret). Site settings, **Deploy tab**:

| Setting | Value |
|---|---|
| Repository / Branch | `LiamMorganDev/towerdive` / `release` |
| Deploy trigger | **On CI success** (waits for every run on the commit: CI + Release desktop) |
| Deploy script | **From the repo**: `scripts/pull-build-deploy.sh` (read at the deployed commit) |
| Pasted fallback | `exec bash /opt/towerdive/deploy/scripts/pull-build-deploy.sh "$@"` |
| Work dir | `/opt/towerdive/deploy` |
| Prebuilt image | `ghcr.io/liammorgandev/towerdive-api` |
| Container stop/start before deploy | off (the script handles containers) |

Monitoring: site URL `https://towerdive.mayzr.online/api` with the server `.env`'s `VANTAGE_API_KEY`; Vantage polls `GET /api/vantage/ping` (the api's `/vantage/ping`: 503 without a key, 401 on a wrong one, else `{ ok, name, version, env, uptime, ts, commit }`). Roll back from the Deploy tab history (**Roll back here**): a `--force` deploy of that commit.

### What a deploy does (`scripts/pull-build-deploy.sh`)

1. **Lock:** `flock` on `deploy/.deploy.lock`; a second deploy waits up to 30 min instead of skipping.
2. **Skip:** `--sha` equal to `logs/last-deployed-hash` → `[VANTAGE_SKIP]`, starts the stack if it's down, exit 0 (`--force` redeploys).
3. **Pull** `towerdive-{api,worker,web}:<sha>` before touching anything. Missing image / GHCR error → exit 1, stack untouched.
4. **Bundle:** copies the api image's `/deploy` (compose file + this script) into `deploy/`, keeping the old compose file as `.prev`.
5. **Up:** `IMAGE_TAG=<sha> docker compose up -d --remove-orphans --wait` (240 s): every service healthy or running and `towerdive-migrate` exited 0. Only services whose image changed are recreated.
6. **Success:** pins `IMAGE_TAG=<sha>` in `.env` (manual `docker compose` commands keep the same version), writes the sha to `logs/last-deployed-hash`, keeps this and the previous release's images and removes older ones.
7. **Failure:** dumps the last 50 log lines per container, restores the previous compose file and brings the previous sha back up (`IMAGE_TAG=<previous sha>`), exit 1. A first deploy has nothing to roll back to.

**Rollbacks don't undo the database.** Keep migrations additive and readable by the previous release (add a column, backfill, drop it a release later).

Manual runs (on the server):

```bash
/opt/towerdive/deploy/scripts/pull-build-deploy.sh --sha=<full hash>           # deploy a commit
/opt/towerdive/deploy/scripts/pull-build-deploy.sh --sha=<older hash> --force  # roll back by hand
```

Logs: `deploy/logs/deploy/deploy-<date>.log` (script) and `deploy/logs/docker/docker-<date>.log` (pulls, compose), pruned after 90 days.

### First-time server setup

1. `mkdir -p /opt/towerdive/deploy /opt/towerdive/data`, then `/opt/towerdive/deploy/.env` from `.env.example` with `NODE_ENV=production`, fresh `POSTGRES_PASSWORD` / `REDIS_PASSWORD` / `AUTH_JWT_SECRET` / `VANTAGE_API_KEY` (`openssl rand`), the URLs above, `RIOT_API_KEY`, OAuth pairs; `chmod 600`.
2. Bootstrap the script once: `docker create` the api image of the first release sha, `docker cp` its `/deploy/.` into `deploy/`, then run it with `--sha=<that sha>` (or let Vantage do the first deploy once the bundle is there).

## Desktop

- Windows only. Unsigned during PoC (SmartScreen warning); add Azure Trusted Signing before public launch.
- Tauri updater signing key in GitHub Actions secrets `TAURI_SIGNING_PRIVATE_KEY` (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; leave unset when the key has no password, GitHub refuses empty secrets). Public key is in `apps/desktop/src-tauri/tauri.conf.json`; updater endpoint `https://github.com/LiamMorganDev/towerdive/releases/latest/download/latest.json`. The app checks it on each fresh launch (release builds only) and installs silently.
- `release-desktop.yml` bakes `VITE_API_URL=https://towerdive.mayzr.online/api` into the bundle (unset → `http://localhost:3000`). Local installer: `pnpm --filter desktop build:installer` (output `apps/desktop/src-installer/target/release/bundle/towerdive_<version>_x64-setup.exe`); needs the MSVC Rust toolchain: `build.rs` refuses windows-gnu, which can't link the WebView2 loader statically). The setup exe is a per-user Rust + WebView2 wizard (no admin): install, rerun to modify/uninstall, and NSIS-style `/P /S /UPDATE /R /ARGS` switches so `tauri-plugin-updater` can run it. Preview any screen without installing: `towerdive-setup.exe --preview <welcome|options|installing|done|manage|modify|uninstall|updater|error>`.

## Secrets

GitHub Actions secrets + server `.env` (`/opt/towerdive/deploy/.env`) only (repo is public). Vantage's GitHub token and webhook secret live in Vantage. `.env` and `.env.example` stay structurally identical.

Accounts (server `.env`, `# ─── Auth ───`): `AUTH_JWT_SECRET` (32+ random bytes, e.g. `openssl rand -base64 48`; **the api refuses to start without it**; changing it signs everyone out), `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (a provider with an empty pair is off: its tile is hidden; both off disables Sign in), `PUBLIC_API_URL` (`https://towerdive.mayzr.online/api`), `WEB_URL` (`https://towerdive.mayzr.online`), `COOKIE_DOMAIN` (empty: web + api share one host). Register the OAuth redirect URIs `{PUBLIC_API_URL}/auth/discord/callback` and `{PUBLIC_API_URL}/auth/google/callback` in each provider console.

`workflow_run` workflows run from the file on the default branch (`main`), so workflow changes must reach `main` before they take effect on `release`.
