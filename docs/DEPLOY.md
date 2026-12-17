# Deploy & Release

## Branches

- `main` = development. Local checks only: `.githooks/pre-push` runs `pnpm check` (Biome, typecheck, Vitest, build) when pushing `main`, plus `pnpm --filter desktop check:rust` (cargo fmt check, clippy `-D warnings`, cargo test in `apps/desktop/src-tauri`) when `cargo` is on PATH. `pnpm install` enables it (`core.hooksPath`).
- `release` = production. Pushing it runs GitHub Actions CI, then deploys / publishes.

## Releasing

The only way to ship. "Release" (from the user) means run all of these, in order:

1. **Clean `main`.** Everything merged, `git status` clean, `main` == `origin/main`.
2. **Gate.** `pnpm check` and `pnpm --filter desktop check:rust` both pass.
3. **Site version.** If anything under `apps/api`, `apps/worker`, `apps/web`, `packages/db`, `packages/shared`, `packages/riot` or the compose/deploy files changed since the last `site-v*` release, bump `version` in the **root** `package.json` (semver: patch = fixes, minor = features). The admin panel shows it as the site version; the api reads it once at start.
4. **Desktop version.** If anything under `apps/desktop/` or a package it uses (`packages/client`, `shared`, `ui`) changed since the last `desktop-v*` release, bump `version` in `apps/desktop/package.json` (semver: patch = fixes, minor = features). No bump = no new installer and no auto-update. `tauri.conf.json` reads this version; don't set it anywhere else.
5. **Commit + push `main`.** `release: desktop vX.Y.Z` (or `release: server` when only the server ships). The pre-push hook re-runs the gate.
6. **Push `release`.** `git push origin main:release` (fast-forward only; never force).
7. **Watch.** `gh run list --branch release` → CI (its `docker` job pushes the server images), then `release-desktop.yml` (if the version is new). On a red run, fix on `main` and repeat from step 2. Vantage deploys the server only once every run on the commit is green, so a red desktop release also holds the server back.
8. **Verify.** Desktop: `gh release view desktop-vX.Y.Z` lists the `*-setup.exe`, its `.sig` and `latest.json`, and `latest.json`'s `version` is `X.Y.Z` (installed apps update on their next launch). Server: Vantage's Deploy tab shows the release sha *Deployed*, `https://towerdive.mayzr.online/api/health` is up, and `ssh root@192.168.0.121 cat /opt/towerdive/deploy/logs/last-deployed-hash` is the release sha.
9. **Release notes.** Write plain-English notes for each surface that shipped (what changed for a user, not commits), in a file in your scratch folder, one `- **Lead.** text` bullet per change and optionally one last line `Behind the scenes: …` for infra/refactors. The admin Releases page parses exactly this shape. Site: `gh release create site-vX.Y.Z --target release --latest=false --title "Site vX.Y.Z" --notes-file <file>`. **`--latest=false` is required**: the desktop updater reads `releases/latest/download/latest.json`, so a site release marked latest would break auto-update. Desktop: after `release-desktop.yml` publishes `desktop-vX.Y.Z`, set its body in the same bullet format (`gh release edit desktop-vX.Y.Z --notes-file <file>`).
10. **Report** what shipped (server / desktop version) and any step that was skipped.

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
- Drizzle migrations run before the new api goes live: `towerdive-migrate` (api image, `node packages/db/src/migrate.ts`) must exit 0 before `towerdive-api` / `towerdive-worker` start, so a failed migration fails the deploy. Migration `0025` (crawler admin) is not `CONCURRENTLY`: its `matches_crawled_at` index build blocks writes to `matches` while it runs, and its `crawled_at` backfill is one `UPDATE` over every crawled row, so expect a short pause on a large `matches` table.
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

So `PUBLIC_API_URL=https://towerdive.mayzr.online/api`, `WEB_URL=https://towerdive.mayzr.online`, `COOKIE_DOMAIN` empty (web + api share one host, host-only cookie), desktop `VITE_API_URL=https://towerdive.mayzr.online/api` and `VITE_WEB_URL=https://towerdive.mayzr.online`.

### Sentry

The EU [Towerdive project](https://towerdive.sentry.io/issues/?project=4512613613699152) collects errors only. Empty DSNs disable capture.

1. Set `SENTRY_DSN` in `/opt/towerdive/deploy/.env` to the public DSN under Project Settings → Client Keys. Compose passes it and the release SHA to the API, migration job, worker and web server. The web root publishes only the public DSN and SHA to the browser.
2. Set `SENTRY_AUTH_TOKEN` there from the Towerdive Admin internal integration with Issue & Event read permission only. Only the API receives this token. Never put it in Vite, GitHub variables or frontend code.
3. Set the GitHub Actions repository variable `SENTRY_DSN` to the same public DSN. The desktop release workflow passes it as `VITE_SENTRY_DSN` to Vite and Cargo. For local builds use the root `.env` for Vite and export the variable for Cargo. Desktop changes take effect on rebuild.
4. After release, verify Admin → Sentry on both clients. Refresh, filter by status or service, and open an issue to inspect its stack in Sentry. Check usage there. Source maps and native symbols are not uploaded automatically.

### Umami (analytics)

Self-hosted Umami (`towerdive-umami`, compose profile `analytics`, published on `127.0.0.1:3002` of the VM) feeds the web's tracking script and the admin **Visitors** page. One-time setup, for the user, on the server and in the proxy:

1. Start it: `docker compose -p towerdive -f docker-compose.prod.yml --profile analytics up -d` in `/opt/towerdive/deploy` (needs `UMAMI_DB_PASSWORD` / `UMAMI_APP_SECRET` in `.env`). Log in at its URL (default `admin` / `umami`; change the password at once), add a website `towerdive.mayzr.online`, note its **website id**, then **Settings → Share URL** (website's Share tab) for the public share link.
2. **Expose it at `stats.towerdive.mayzr.online`**: a second nginx-proxy-manager proxy host (Cloudflare proxied, same `*.mayzr.online` cert, Force SSL, Websockets on) forwarding `http` → `192.168.0.121` : `3002`. The proxy runs on another host and the compose file publishes Umami on `127.0.0.1:3002` only, so first change its `ports` to `["3002:3000"]` (LAN-published like api/web);
3. **Allow framing by the web origin.** The Visitors page iframes the share URL from `https://towerdive.mayzr.online`, and Umami's default `X-Frame-Options: SAMEORIGIN` blocks that. In the proxy host's Advanced tab: `proxy_hide_header X-Frame-Options;` and `add_header Content-Security-Policy "frame-ancestors https://towerdive.mayzr.online http://tauri.localhost" always;` (`http://tauri.localhost` = the desktop app's admin Visitors page). If the web later sets its own CSP, its `script-src` and `frame-src` must include `https://stats.towerdive.mayzr.online` (the tracking script and the iframe).
4. Set in the server `.env`: `UMAMI_SHARE_URL` (the share link from step 1), `UMAMI_SCRIPT_URL=https://stats.towerdive.mayzr.online/script.js`, `UMAMI_WEBSITE_ID`; then redeploy (or `docker compose -p towerdive -f docker-compose.prod.yml up -d` in `/opt/towerdive/deploy`; both flags are needed, as the deploy script sets them) so the containers pick them up.

Unset `UMAMI_SHARE_URL` = Visitors shows "Umami isn't set up"; unset script URL or website id = no tracking script.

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

Monitoring: site URL `https://towerdive.mayzr.online` (no `/api`: Vantage appends `/api/vantage/ping` itself; with `/api` it polls `/api/api/vantage/ping`, gets 404 and shows *degraded*) with the server `.env`'s `VANTAGE_API_KEY`; Vantage polls `GET /api/vantage/ping` (the api's `/vantage/ping`: 503 without a key, 401 on a wrong one, else `{ ok, name, version, env, uptime, ts, commit }`). Roll back from the Deploy tab history (**Roll back here**): a `--force` deploy of that commit.

### Homepage

gethomepage.dev `customapi` widget: `GET /api/homepage/stats` (the api's `/homepage/stats`) with the server `.env`'s `HOMEPAGE_API_KEY` as `x-api-key` header or `?apiKey=` (503 without a key, 401 on a wrong one). Returns `[{ label, value }]` by fixed index: 0 Users, 1 New users (7d), 2 Profiles, 3 Matches, 4 Services (`ok / total`), 5 Queued (waiting + active), 6 Failed jobs, 7 Version, 8 Commit. Only append; homepage maps by index.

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

1. `mkdir -p /opt/towerdive/deploy /opt/towerdive/data`, then `/opt/towerdive/deploy/.env` from `.env.example` with `NODE_ENV=production`, fresh `POSTGRES_PASSWORD` / `REDIS_PASSWORD` / `AUTH_JWT_SECRET` / `VANTAGE_API_KEY` / `HOMEPAGE_API_KEY` (`openssl rand`), the URLs above, `RIOT_API_KEY`, OAuth pairs; `chmod 600`.
2. Bootstrap the script once: `docker create` the api image of the first release sha, `docker cp` its `/deploy/.` into `deploy/`, then run it with `--sha=<that sha>` (or let Vantage do the first deploy once the bundle is there).

## Desktop

- Windows only. Unsigned during PoC (SmartScreen warning); add Azure Trusted Signing before public launch.
- Tauri updater signing key in GitHub Actions secrets `TAURI_SIGNING_PRIVATE_KEY` (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; leave unset when the key has no password, GitHub refuses empty secrets). Public key is in `apps/desktop/src-tauri/tauri.conf.json`; updater endpoint `https://github.com/LiamMorganDev/towerdive/releases/latest/download/latest.json`. The app checks it on each fresh launch (release builds only) and installs silently.
- The site's **Download app** button (navbar + home, web only) links to `/download` on the web server: it reads `latest.json` from the latest release and 302s to its setup `.exe` (cached 10 min; unreachable → the releases page). Keep `latest.json` in the release (`build-installer.mjs --sign --tag --repo` writes it), or the button falls back to the releases page.
- `release-desktop.yml` bakes `VITE_API_URL=https://towerdive.mayzr.online/api` (unset → `http://localhost:3000`) and `VITE_WEB_URL=https://towerdive.mayzr.online` (the address bar's links; unset → `http://localhost:3001`) into the bundle. Local installer: `pnpm --filter desktop build:installer` (output `apps/desktop/src-installer/target/release/bundle/towerdive_<version>_x64-setup.exe`); needs the MSVC Rust toolchain: `build.rs` refuses windows-gnu, which can't link the WebView2 loader statically). The setup exe is a per-user Rust + WebView2 wizard (no admin): install, rerun to modify/uninstall, and NSIS-style `/P /S /UPDATE /R /ARGS` switches so `tauri-plugin-updater` can run it. Preview any screen without installing: `towerdive-setup.exe --preview <welcome|options|installing|done|manage|modify|uninstall|updater|error>`.

## Secrets

GitHub Actions secrets + server `.env` (`/opt/towerdive/deploy/.env`) only (repo is public). Vantage's GitHub token and webhook secret live in Vantage. `.env` and `.env.example` stay structurally identical.

Accounts (server `.env`, `# ─── Auth ───`): `AUTH_JWT_SECRET` (32+ random bytes, e.g. `openssl rand -base64 48`; **the api refuses to start without it**; changing it signs everyone out), `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (a provider with an empty pair is off: its tile is hidden; both off disables Sign in), `PUBLIC_API_URL` (`https://towerdive.mayzr.online/api`), `WEB_URL` (`https://towerdive.mayzr.online`), `COOKIE_DOMAIN` (empty: web + api share one host). Register the OAuth redirect URIs `{PUBLIC_API_URL}/auth/discord/callback` and `{PUBLIC_API_URL}/auth/google/callback` in each provider console.

Admin panel and analytics (server `.env`, `# ─── Admin ───` and `# ─── Umami (analytics profile) ───`): `ADMIN_USER_IDS` (comma-separated towerdive user ids allowed into `/admin`, also the only accounts that can sign in while sign-ins are Closed; empty = nobody; find yours with `select id, display_name from users`) → **api**; `UMAMI_SHARE_URL` (Umami share link the Visitors page embeds) → **api** and **worker** (the System page and the worker's health snapshots HEAD it; the worker also gets `API_URL=http://towerdive-api:3000` to check the api); `UMAMI_SCRIPT_URL` + `UMAMI_WEBSITE_ID` (tracking script) → **web** only. All optional (`${…:-}` in `docker-compose.prod.yml`), and read at container start, so a change needs `docker compose up -d`.

**Scrapers** (server `.env`, Scrapers section). Set `SCRAPERS_ENABLED=false` and recreate the worker to skip all build, tier and profile scrapers. Any other value or an unset variable leaves admin source settings in control. Configure `RIOT_API_KEY` for profile refreshes and crawling. This switch prevents new scraper requests. It does not remove previously stored data.

`workflow_run` workflows run from the file on the default branch (`main`), so workflow changes must reach `main` before they take effect on `release`.
