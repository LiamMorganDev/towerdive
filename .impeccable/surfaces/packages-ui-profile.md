---
version: 1
slug: "packages-ui-profile"
primary_target: "packages/ui/profile"
related_targets: ["apps/web","apps/desktop"]
---

## Scope

Player profile page, shared by the desktop app and the website through `packages/ui`. Mode: Operate. It sets the visual world that the champion build page, tier list, live game, desktop home and overlay all inherit.

Audience and task: ranked climbers checking themselves, friends or opponents between games. They read rank and form, their win levers and recent games at a glance.

Constraints:
- The default theme is in the Dracula/Catppuccin family.
- The 16 region themes restyle more than colour (terrain texture as well as palette) on a fixed structure.
- Nothing that reads as a SaaS dashboard, Riot client gold filigree, or clutter.
- Win/loss never relies on colour alone.

**Status: a direction, not a fixed design.** The user picked it as a heading. Later builds may change the layout, components and exact values. Only the thesis and the signature move below are committed.

## Direction contract

THESIS: Your games are the light. A stat backed by many games glows like a lit city; a thin sample is a dim pinprick. This replaces the category's flat dark-navy card grid, where every number looks equally sure.

OWN-WORLD: The night side of a map, never a night sky (no stars, constellations or astrology). Catppuccin Mocha crust/base ground (#11111B / #1E1E2E) with surface seams (#313244). Warm sodium light (#F9E2AF, peach #FAB387) is used only for confidence/sample size. Blue side is #89B4FA with round marks, red side #F38BA8 with diamond marks, mauve #CBA6F7 for nav and selection. Seams are one device pixel, with no drop shadows. Labels are condensed caps; figures are tabular.

STORY: The player sees at once which of their patterns are proven and which are guesses. They trust the bright ones, play to the levers, and keep queueing with towerdive open.

FIRST VIEWPORT: A left nav rail. Above the fold, a header band showing a faint dark "map" of the champion pool: each champion is a lit spot sized by games played, with Riot ID, level and role at bottom-left and rank/LP/record at top-right. Below it, two columns: win levers on the left (a light point per lever, bloom = games, value right-aligned) and the match history table on the right. The primary action is search, plus Update on the profile.

FORM: Earth at Night (night-light map), 7th on my grounded list in re-roll round 1, steered toward fog of war and the category standard. seed: 4386d44a149ce746. Raises:
- Confidence is also shown as hatch density, so it reads without colour (from Exposure Record).
- Every lever opens onto the games that prove it (from Monochrome Marketing).
- The champion pool is a dense whole-cell grid, not a short top-3 list (from Convention Catalog).
- All rules are one device pixel (from Centre-Rail Edition).
- Debrief and live game take the full viewport (carried from round 1).

SIGNATURE MOVE: light intensity = sample size, used consistently across levers, champion pool, matchups and tier lists. Glow never decorates anything else.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Reference sketch: `.impeccable/mocks/decision/r2-assigned.html` (direction only, not a spec).
