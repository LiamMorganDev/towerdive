---
name: ship
description: Ship towerdive: clean up worktrees, push main, and release (version bumps, gate, release branch, CI watch, desktop + site release notes). Use when the user says "/ship", "release", "ship it", or "push main and release".
---

# /ship

Follows [docs/DEPLOY.md § Releasing](../../../docs/DEPLOY.md#releasing) step by step. Only run the release half when the user asked for a release (never push `release` otherwise). Report in one short block at the end.

## 1. Worktrees

1. `git worktree list` and, per worktree: `git -C <wt> status --short`.
2. Merged = `git rev-list --left-right --count main...<branch>` shows right count `0` (branch has no commits main lacks).
3. Remove only **merged + clean**: `git worktree remove <path>`. If it fails with "Directory not empty" (leftover ignored `node_modules`), delete the folder (PowerShell `Remove-Item -Recurse -Force`), then `git worktree prune`.
4. Delete the branch with `git branch -d` (safe; refuses unmerged).
5. **Keep and report** anything dirty or with untracked files (uncommitted work may be in progress). Never `-f` a worktree that has real changes. Ignore the current worktree.
6. Don't touch other branches unless asked.

Known gotcha: a worktree whose tracked files all show ` D` is a half-deleted checkout. Check that the only untracked entries are `node_modules` / `.turbo`, then it is safe to remove.

## 2. Push main

1. Main checkout must be clean and `main` == `origin/main` plus the commits you intend to ship (`git status -sb`, `git log origin/main..main`).
2. `git fetch origin` first.
3. `git push origin main`. The pre-push hook runs `pnpm check`. If it fails, fix on main and retry; never `--no-verify`.

## 3. Release

1. **Decide bumps** from what changed since the last tag:
   - Site: `git diff --stat site-vX.Y.Z..main -- apps/api apps/worker apps/web packages/db packages/shared packages/riot` (or `origin/main` if the release branch is behind; compare with the last `site-v*` tag, not the release commit). Changed → bump root `package.json` `version`.
   - Desktop: same for `apps/desktop packages/client packages/shared packages/ui` vs last `desktop-v*`. Changed → bump `apps/desktop/package.json` `version`.
   - Semver: fixes = patch, user-visible features = minor. A change in `packages/ui` counts for desktop even if it's a web page.
   - Only bump what changed. Server-only = `release: server vX.Y.Z`.
   - If unsure whether a change is a fix or feature, ask (AskUserQuestion) before committing.
2. Gate: `pnpm check` and `pnpm --filter desktop check:rust` both exit 0. Fix failures in changed files.
3. Commit on main: `release: desktop vX.Y.Z + server vX.Y.Z` (drop the part that didn't ship). No Co-Authored-By trailer.
4. `git push origin main` (pre-push re-runs the gate).
5. `git push origin main:release` (fast-forward only, never force).
6. Watch CI: `gh run list --branch release --limit 3`, then `gh run watch <id> --exit-status`. On red: fix on main, repeat from step 2.
7. Desktop: `release-desktop.yml` runs on green CI (only if the version is new). `gh run watch <id> --exit-status`, then `gh release view desktop-vX.Y.Z --json assets` should list `*-setup.exe`, `.sig`, `latest.json`. Check `curl -sL https://github.com/LiamMorganDev/towerdive/releases/latest/download/latest.json` shows the new version.
8. Server: `curl -s -o /dev/null -w "%{http_code}" https://towerdive.mayzr.online/api/health` → 200. Vantage deploys once every run is green. Hash check `ssh root@192.168.0.121 cat /opt/towerdive/deploy/logs/last-deployed-hash` needs LAN/tailnet access; if it returns nothing, say "not verified" rather than assume.

## 4. Release notes (desktop AND site, whatever shipped)

Write one file per surface in the scratchpad. Each change is one bullet `- **Lead.** plain-English user-facing text`. Optional last line `Behind the scenes: …` for infra, refactors, Sentry, docs. No commit subjects.

- Desktop (if shipped): `gh release edit desktop-vX.Y.Z --notes-file <file>` (after the desktop workflow publishes it).
- Site (if shipped): `gh release create site-vX.Y.Z --target release --latest=false --title "Site vX.Y.Z" --notes-file <file>`. **`--latest=false` is mandatory**: the desktop updater reads `releases/latest`.
- A surface with no user-facing change still gets a one-line `Behind the scenes:` note, not a blank.

## 5. Report

One block: versions shipped, CI result per workflow, release URLs, worktrees removed vs kept (with reason), any step not verified.
