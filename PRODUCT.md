# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(Two surfaces share one React UI package: a Tauri 2 Windows desktop app (WebView2) and a website. Both are web-rendered; the desktop app adds an in-game overlay window.)

## Stack

Decided in docs/ARCHITECTURE.md: pnpm + Turborepo monorepo; desktop Tauri 2 + React 19 + Vite; website TanStack Start; shared `packages/ui` with Tailwind 4, shadcn/Radix, Motion; API Hono + Drizzle + Postgres 17.

## Users

Ranked solo-queue League of Legends players, roughly Gold to Diamond, who want to climb. They use towerdive around every game: before queueing (profile, builds), in champ select (rune/item import, scout vs enemy picks), in game (light overlay), and after the game (debrief, insights). They care more about their own patterns than about pro meta.

## Product Purpose

A League of Legends–only stats platform: profiles, match history, live-game scouting, one-click rune/build/item-set import, tier lists and matchups, plus personal Insights and Encounters about the player's own games. Success: players replace Blitz/op.gg/u.gg with towerdive and keep it running every session because it's lighter and tells them something about themselves the others don't.

## Positioning

The clean one: no ads, no Overwolf, tiny and fast. The reason to stay is personal insight: win/loss levers, habits and session fatigue, recurring players, and a post-game debrief measured against the player's own history, not just global averages.

## Operating Context

- Desktop app runs alongside the League client for hours, usually on a second glance between games; the overlay sits on top of the game itself.
- Champ select is a 30-second, high-pressure window: import and scout must be one click.
- Website is used for lookups (own profile, friends, opponents) on desktop and phone.
- Players are mid-session, often tilted or tired; information must land in a glance.

## Capabilities and Constraints

- See docs/SPEC.md for v1 features and the PoC vs public-launch phases.
- Riot policy gate (SPEC §5): no MMR calculators, no info the player couldn't see in game, no enemy cooldown/ult timers, masked champ-select names stay masked. Must show "isn't endorsed by Riot Games" disclaimer on site and app.
- Name "towerdive" is generic slang; product must not use Riot trademarks or item/plant names in its branding.
- Riot static assets (champion, item, rune icons via Data Dragon / CommunityDragon) may be used for the data itself.
- Windows only for desktop v1. Free, no ads in v1.
- Accounts: Discord/Google OAuth only; never a Riot sign-in.

## Brand Commitments

- Name: towerdive.
- Descriptor: "the League of Legends companion app". Use it in the README, the site meta description, the PWA manifest and store copy. The product is a companion to the game client, not a replacement for it.
- Voice: gamer-native and a little cheeky ("you facechecked a 0/5 Darius, 3 games running"), playful in empty states and debriefs, plain and exact in data and errors. Never toxic, never mocks a player's rank or skill.
- Default colour theme, named **towerdive**, follows the Dracula / Catppuccin family (soft dark ground with a violet cast, pastel accents); region themes are alternatives to it.
- 16 Runeterra region themes (14 champion regions + Blessed Isles and Camavor) ship, picked in Settings; optional auto-match to the hovered/locked champion (champion regions only) is the next slice. Carried over from BlitzBlock.

## Evidence on Hand

- No users, testimonials, press or benchmarks yet; do not fabricate any.
- BlitzBlock (C:\code\blitzblock) is the predecessor whose Insights, Encounters, debrief and region themes inspire this product.

## Product Principles

1. A glance beats a page: every screen must answer its question in the time between two games.
2. Lean is a feature: never trade speed or memory for decoration.
3. About you, not the meta: personal patterns get the prime spot; global stats support them.
4. Play within Riot's rules: if a feature needs hidden info, it doesn't ship.
5. Talk like a duo partner, not a dashboard.

## Accessibility & Inclusion

No product-specific requirement established beyond WCAG AA. Note: win/loss and team colours must not rely on red/green alone (common colour-blindness among players).
