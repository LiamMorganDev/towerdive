---
version: 1
slug: "packages-ui-profile"
primary_target: "packages/ui/profile"
related_targets: ["apps/web","apps/desktop"]
---

## Scope

Player profile page, shared by the desktop app and the website through `packages/ui`. Mode: Operate. It sets the conventions the champion page, tier list, live game, desktop home and overlay inherit, and it sits under the global top navbar (docs/SPEC.md "Site structure").

Audience and task: ranked climbers checking themselves, friends or opponents between games. They read rank, recent games and champion pool at a glance, then open a game or the Insights tab for the why.

Constraints:
- Default theme is Catppuccin Mocha; region themes restyle more than colour later (texture slot kept, unused by default).
- Win/loss never relies on colour alone (round mark = win, diamond = loss).
- Fully mobile compatible: every change verified at 390 as well as 1440 and the desktop app's 1200x800 window.

## Direction contract

THESIS: A category-standard stats profile, the way op.gg / u.gg / Blitz lay it out, made cleaner and lighter. The user rejected the "Earth at Night" lit-map direction; familiarity is the point here.

OWN-WORLD: Catppuccin Mocha: crust page (#11111B), base panels (#1E1E2E) with mantle headers (#181825), surface0 one-device-pixel seams, no drop shadows. Mauve (#CBA6F7) for primary action, selection and focus. Blue #89B4FA win with round mark, pink-red #F38BA8 loss with diamond mark, yellow #F9E2AF for MVP and the "Low sample" tag. Condensed caps (Barlow Condensed) for labels and big figures, Barlow for text, tabular figures.

STORY: The player finds a profile from the always-on search, reads rank and recent form in one glance, opens any match for stats, items, a 10-player scoreboard with MVP/placement and how it compares to their own games, and checks Insights for win levers.

FIRST VIEWPORT: Global top navbar (wordmark, Champions / Tier list / Live game, Riot ID search, account menu with own profile, favourites, settings). Profile header: icon with level, Riot ID, region and main role, Update and Favourite. Tabs Overview / Insights (plus Champions below lg). Overview at lg+: left sidebar with Ranked Solo/Duo card and season champion list; right: match history, the hero. Below lg: rank card, then match history; champions in their own tab.

FORM: Conventional reference-app profile. seed: none (pinned) — "im also not a fan of this constellation direction at all, lets just make it more generic like our reference apps for now"; "Fully conventional".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
