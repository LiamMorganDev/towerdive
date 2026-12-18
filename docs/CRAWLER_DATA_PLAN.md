# Crawler data + live speed plan (2026-12-17)

> Build plan for slices A–D. Delete this file (and `docs/mocks/live-progressive.html` once C ships) when every slice has landed.

Repo: towerdive (`C:/code/facecheck`, main checkout). Read `CLAUDE.md` and the docs it links before building. Docs are the source of truth; a change to documented behaviour updates the doc in the same change.

## Context (already done, merged to `main` as 1a16ad0, not pushed)

- Crawler fills its Riot budget: `PLAYERS_PER_REGION` 5 (`packages/shared/src/crawl.ts`), `LOW_SHARE` 0.85 (`packages/riot/src/index.ts`), tier-list platforms (EUW1, EUN1, NA1, KR) get 2 turns per round in `pickForRegion` (`apps/worker/src/crawl/jobs.ts`).
- Riot key is a **personal key**: 20/1 s and 100/2 min per routing host. Method limits are far higher; the app limit is what binds. Production key only after scrapers are off (SPEC §2).

## Slices

| Slice | What | UI | Status |
|---|---|---|---|
| A | Live speed: live-triggered refreshes low lane + light; Riot puuid cache | none | building (child thread, own worktree; started 2026-12-17) |
| B | Crawler data: store bans → crawler pick/ban rate; @10 gold/CS/XP + lane-opponent diffs | none (data + api) | ready to start |
| C | Progressive live page (show game straight after spectator, fill ranks/mastery per player after) | mock approved | after A lands |
| D | New stats UI (mock first, after B lands): @10 on matchup page + champion Matchups list + profile benchmark; game-length win-rate curve + "Best with" synergy pairs on champion page; early/late tag on tier list | mock first | after B lands + mock approved |

### Slice A — live speed (backend only)

Problem (from code): a found live game queues a `renew` profile refresh for all 10 players (`apps/worker/src/live/jobs.ts` `refreshGamePlayers`). Each refresh can make ~50 match-v5 calls (ids ×2, new details, `BACKFILL` 10, `TIMELINES` 20 in `apps/worker/src/profiles/riot.ts`) on the **regional** host, all on the default (on-demand) lane → ~500 calls vs 100 / 2 min → the regional host (`europe` for EUW) is saturated ~10 min. `account-v1` (used by every live check, `checkLive` in `apps/worker/src/live/check.ts`) is on the same regional host, so live polls, profile pages and the crawler all queue behind it. Also every live check (status polls every 5–10 s) calls `accountByRiotId` again.

Decided by the user:
1. **Low lane + light refresh**: live-triggered profile refreshes use `riot.lowPriority` and skip Riot backfill + timelines (the live page only needs stored records). Keep scraper `renew` behaviour as is.
2. **Cache the Riot-key puuid** per platform + Riot ID so repeated live checks don't call account-v1 each time.

Acceptance criteria:
- A live-triggered refresh job carries a marker (e.g. an optional field on `profileRefreshJobSchema` in `packages/shared`, default = today's behaviour); the worker then uses the low-priority Riot client and fetches no backfill and no timelines. Normal, Update-button and full refreshes unchanged.
- A user-initiated refresh for the same player while a light live job is **waiting** is not silently downgraded: it replaces the waiting light job (same pattern as the admin full refresh replacing a waiting job, `PROFILE_SOURCES.md` § Refresh) or is otherwise served at normal priority.
- A second live check for the same platform + Riot ID within the cache TTL makes **0** account-v1 calls (unit test with a fake riot client). Pick a TTL and say why (Redis is available in the worker; no new dependency). A cached puuid that spectator/league reject must not break the page (fall back to a fresh lookup).
- Riot calls stay server-side in BullMQ jobs (repo rule).
- Tests for both; `pnpm check` green (`DATABASE_URL=... ` for DB tests; dev DB: `docker compose --env-file .env.example up -d`, start Docker with `pwsh -File ~/.claude/scripts/docker-up.ps1`).
- Docs: `docs/ARCHITECTURE.md` (Live game bullet, profile refresh), `docs/PROFILE_SOURCES.md` (§ Riot API gap fill budget, § Refresh) updated in the same change.

### Slice B — crawler data (backend; not started)

Decided: store per-match bans (`teams[].bans` from match-v5) and compute crawler pick + ban rate so the tier list stops depending on op.gg for them (crawler primary at the usual ≥ 200 games threshold per row); add `gold_at_10` / `cs_at_10` / `xp_at_10` (timeline frame 10, same rules as @15) and lane-opponent @10 diffs in matchup aggregates. Schema (Drizzle) + Zod + migration in lockstep. Derived rows only. Update DATA_SOURCES.md (tier list pick/ban row, crawler rules), ARCHITECTURE.md tables.

### Slice C — progressive live page (mock APPROVED 2026-12-18; starts after A lands)

Approved mock = spec: https://claude.ai/artifact/NmGuBvAQbyzE5vHKTT8aTQ (offline copy: `docs/mocks/live-progressive.html`, open in a browser) — build every element exactly; any difference needs the user's approval (AskUserQuestion).

Decisions: skeleton bar placeholder (pulse off) with a 12px spinner before it (only the spinner moves); per-player arrival (worker saves partial results while the job is queued → `liveResponseSchema` needs a per-player loaded/pending/failed marker, schema + types + validation in lockstep); fade-in `fc-fade-in` 320 ms, same-poll players staggered 40 ms in reading order, never re-fade; auto-retry phase 2 once straight away for missing players (on top of riot client 429 retries), then failed slots "—" (title "Riot didn't answer") + "Ranks unavailable · Retry" in the subject card meta row (reserved box); Refresh re-runs both phases; subject-line rank uses the same placeholder; poll 1 s while phase 2 is partial, else `POLL_MS` 2 s.

Phase 1 = spectator + DB (subject card, bans, kits, Riot IDs/hidden, stored record, guessed roles). Phase 2 = Solo/Duo rank per player + mastery where no record.

Slots, sizes, a11y (aria-busy per teams section, one persistent polite sr-only `role="status"`: "Game loaded. Loading ranks…" / "Still loading ranks, trying again…" / "Ranks loaded." / "Ranks unavailable."), reduced motion (no spinner, no fade, swap in place), desktop lane-pair vs phone panel layouts: full spec in the designer's handback, copied here:
- Desktop rank cell bars 110×10 + 64×8; phone rank line bar 96×10 (12px line height); mastery slot bars 52 + 40; subject line bar 104×10; rows keep `min-h-[78px]`; no layout shift.
- Spinner: 2px ring, seam-strong track, fg-sub top, 0.8 s linear, 6px gap, `aria-hidden`.
- Retry: fg semibold underline text button ≥ 24px tall; hidden + unfocusable while the note is hidden.
- Hidden players have no phase-2 slots.

Impeccable finish (stage 4): frontend-engineer runs `audit` + `polish` on the live page; qa-tester checks. UI handback per `ui-handback` (before/after, desktop + phone 390). Live fine-tune candidates: spinner size/contrast, failure note weight.

### Slice D — UI (not started)

Mock first (ux-designer, Artifact, options + "Copy my picks"), user approval, then build exactly to the mock. Profile benchmark (your @10 vs Emerald+ average) was chosen by the user: SPEC §5 crawler row ("no per-player rating or comparison") must be updated to allow it, with a policy check note.
