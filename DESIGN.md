---
name: towerdive
description: A conventional League of Legends stats platform in Tower Dusk (Catppuccin Mocha pushed toward violet dusk), shared by the website and the Windows desktop app.
colors:
  ground: "#100f1c"
  raised: "#1d1b2e"
  raised-2: "#171528"
  seam: "#332f4d"
  seam-strong: "#4a4568"
  fg: "#d6dbf5"
  fg-sub: "#aab0d0"
  fg-faint: "#9599b8"
  accent: "#cba6f7"
  accent-ink: "#100f1c"
  win: "#89b4fa"
  loss: "#f38ba8"
  valor: "#fab387"
  warn: "#f9e2af"
  live: "#3fd17a"
typography:
  display:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 0.95
  headline:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    letterSpacing: "0.1em"
  body:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  body-sm:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    fontFeature: "tnum"
  label:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.1em"
  wordmark:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "72px"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "-0.01em"
  search-home:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
rounded:
  xs: "3px"
  sm: "4px"
  fc: "8px"
  full: "9999px"
spacing:
  gutter-phone: "16px"
  gutter-wide: "40px"
  gap: "16px"
  gap-lg: "20px"
  row: "10px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.title}"
    rounded: "{rounded.fc}"
    padding: "0 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.fg}"
    typography: "{typography.title}"
    rounded: "{rounded.fc}"
    padding: "0 16px"
    height: "36px"
  button-outline-hover:
    textColor: "{colors.accent}"
  button-ghost:
    textColor: "{colors.fg-sub}"
    typography: "{typography.title}"
    rounded: "{rounded.fc}"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.fg}"
  panel:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.fc}"
  panel-header:
    backgroundColor: "{colors.raised-2}"
    textColor: "{colors.fg}"
    typography: "{typography.title}"
    padding: "0 16px"
    height: "44px"
  input-search:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.fg}"
    typography: "{typography.body}"
    rounded: "{rounded.fc}"
    padding: "0 12px 0 36px"
    height: "36px"
  chip-mvp:
    textColor: "{colors.warn}"
    typography: "{typography.label}"
    rounded: "{rounded.xs}"
    padding: "0 4px"
  chip-valor:
    textColor: "{colors.valor}"
    typography: "{typography.label}"
    rounded: "{rounded.xs}"
    padding: "0 4px"
  chip-placement:
    backgroundColor: "{colors.seam}"
    textColor: "{colors.fg-sub}"
    rounded: "{rounded.xs}"
    padding: "0 4px"
  nav-top:
    backgroundColor: "{colors.ground}"
    height: "56px"
  tab-active:
    textColor: "{colors.accent}"
    typography: "{typography.title}"
    height: "48px"
  tab-count:
    backgroundColor: "{colors.seam}"
    textColor: "{colors.fg-sub}"
    rounded: "{rounded.xs}"
    padding: "0 5px"
  segmented:
    textColor: "{colors.fg-sub}"
    typography: "{typography.label}"
    rounded: "{rounded.fc}"
    padding: "0 10px"
    height: "28px"
  segmented-on:
    backgroundColor: "{colors.seam}"
    textColor: "{colors.fg}"
  winrate-bar:
    backgroundColor: "{colors.seam}"
    rounded: "{rounded.xs}"
    width: "44px"
    height: "6px"
---

# Design System: towerdive

## Overview

**Creative North Star: "The Familiar Scoreboard"**

towerdive looks like the stats sites its players already know (op.gg, u.gg, Blitz, xdx.gg, deeplol, Porofessor): a sticky top bar, a profile header, tabs, a sidebar of rank and champions, and a long match history table that is the hero of the page. The difference is in the finish. It is cleaner, lighter and quieter than the reference apps: one container, one-device-pixel seams, no shadows, no ads, no decoration. Familiarity is the point; a player who has used op.gg finds everything where they expect it.

The palette is Catppuccin Mocha, unmodified: a crust page ground, base panels with mantle headers, surface0 seams, and pastel accents. Mauve carries action, selection and focus. Blue and pink-red carry win and loss, always with a shape beside them. Yellow carries MVP and peach carries VALOR. Type is two families: Barlow Condensed in caps for labels, headings and big figures, and Barlow (the same family at normal width) for everything you read. Every figure is tabular so columns line up.

The density is a data table's: 14px body, 10px row padding, 16px gutters on a phone. The layout starts at a 390px phone and grows to the 1200x800 desktop app window and a 1440px browser; nothing is designed for desktop first. The direction rejected a lit-map / constellation "Earth at Night" world; there is no glow and no map motif; the default theme's only texture is Tower Dusk's faint diagonal hatch on the profile header and squad hero. The exceptions are champion art behind a header: Home's splash (a random champion, random skin) and the faded header band on the champion page and the profile (user-approved 2026-12-11; see Home and Header art below), and the end-game share card's splash (approved 2026-12-12; see End-game summary). No other page shows art behind its content.

**Key Characteristics:**
- Conventional reference-app structure: top navbar, header, tabs, sidebar plus hero history.
- Catppuccin Mocha palette, tonal layering, no drop shadows.
- One-device-pixel seams on every rule and border.
- Win/loss carried by shape first (round vs diamond), colour second.
- Condensed caps for labels and figures, Barlow for reading text, tabular numerals everywhere.
- Mobile-first: every surface works at 390px with no horizontal page scroll.

## Colors

Catppuccin Mocha as shipped: four stepped dark neutrals for ground, panels and seams, three text tones, and four pastels that each have exactly one job.

### Primary
- **Mocha Mauve** (accent): primary buttons, the active tab and its 2px underline, the wordmark, "Show all" links, text selection (35% mix), caret, and the 2px focus outline. On a filled button, text is **Crust Ink** (accent-ink).

### Secondary
- **Mocha Blue** (win): win marks, win labels, the 6% win-row tint in match history, and "better than usual" trend icons. Also stands for blue side.
- **Mocha Pink-Red** (loss): loss marks, loss labels, the 6% loss-row tint, "worse than usual" trend icons, and input error text and borders. Also stands for red side.

### Tertiary
- **Mocha Peach** (valor): the best player on the losing team.
- **Mocha Yellow** (warn): the MVP chip, the thin-data notice strips on Insights / Win levers (8% tint), and the filled favourite star.

### Presence
- **Live Green** (live, `--fc-live`, default `#3fd17a`): presence only: the favourites menu's presence dot (and the one-shot ring when a favourite enters a game) and the desktop League client's in-game dot/pill. Lime `#a8d94a` in Blessed Isles, Camavor, Freljord, Ixtal and Shadow Isles, whose accent or win is already green.
- **Tier colours** (`packages/ui/src/lib/tier-colour.ts`, the same in every theme): rank text in the favourites menu: Iron `#a19d94`, Bronze `#c58e5d`, Silver `#b5c2cc`, Gold `#e6c15c`, Platinum `#7fb3a6` (muted), Emerald `#34c6da` (cyan, so green only means presence), Diamond `#8fb1ff`, Master `#c98cf0`, Grandmaster `#f0959b`, Challenger `#f5d98c`; "Unranked" fg-faint.

### Neutral
- **Crust Ground** (ground): the page, the sticky navbar, outline-button fill.
- **Base Raised** (raised): panels, inputs, menus, stat grids and scoreboards.
- **Mantle Raised** (raised-2): panel header rows, expanded match detail, nested lever rows, image wells, row hover.
- **Surface0 Seam** (seam): every rule and border, plus neutral placement chips and skeletons.
- **Surface1 Seam Strong** (seam-strong): hovered input border and scrollbar thumb.
- **Mocha Text** (fg): primary text.
- **Subtext0** (fg-sub): secondary values, body copy in empty states.
- **Overlay2** (fg-faint): meta lines, table headers, placeholders, disabled items. Chosen over darker overlays because it holds 4.5:1 on panels and on the win/loss row tints.

### Named Rules
**The Theme Slot Rule.** Colours live in `--fc-*` variables inside a `[data-theme]` block; components only ever use the semantic names above. The default is `towerdive` (Tower Dusk: this palette, a dusk navbar band, a 40%-opacity diagonal-hatch motif and an 8px radius). The 16 region themes (SPEC §3.1; ids and names in `packages/ui/src/themes/registry.ts`) redefine the whole set, including their own win/loss pair, plus `--fc-band` (navbar gradient), `--fc-motif` / `--fc-motif-size` (a 60%-opacity accent motif of chevrons, hexes, waves, dots, diagonals or a grid; 40% in towerdive), `--fc-header-ground` (the profile header / squad hero backdrop gradient, always `cover`), `--fc-texture` / `--fc-texture-size` (that gradient + the motif at full strength, for anything else) and `--fc-radius` (0 Noxus, 2 Zaun/Camavor, 3 Piltover, 4 Bilgewater/Freljord/Shadow Isles, 5 Shurima, 6 Demacia/Runeterra, 8 default/Ixtal/Targon/Blessed Isles, 10 Bandle/Ionia, 12 The Void). Every theme, towerdive included, sets band and texture, but no layout may depend on them. **The Texture Rule (2026-12-15):** the motif is never painted at full strength over a header: it is its own layer at the owner's **texture strength** (0–100 %, default 60 %; profile and squad look; layer opacity = strength², `motifOpacity`, so 100 % is strong and the low end stays subtle), drawn inside `SplashBand` under the splash's side + bottom fades, or without a splash as `MotifLayer` masked to the same fade shape, so it never runs hard into an edge. `data-theme` also works on any element to scope a theme (the picker's swatches).

**The Theme Guard Rule.** `themes.test.ts` fails the build if any theme block misses a var, if fg, fg-sub, fg-faint, win or loss drops under 4.5:1 on panels or the 6% win/loss row tints, if accent-ink on accent drops under 4.5:1, if accent, win and loss sit closer than 30° in hue, if live drops under 4.5:1 on panels or sits within 30° of accent, win or loss, or if a tier colour drops under 4.5:1 on any theme's panels. Per-theme win/loss is allowed because the shapes carry the meaning.

**The One Job Rule.** Each pastel means one thing. Mauve is action and focus, blue is win, pink-red is loss, yellow is MVP or caution. Never use win blue for a link or mauve for a result. One exception (approved 2026-12-14): yellow also marks the ultimate (R) tile in the in-game skill overlay.

*Approved exception (2026-12-14): champ select companion team sides.* The desktop `/champ-select` page tints **Your team** with win blue and **Enemy team** with loss pink (header at 14%, a 3px inset edge at 40%), Blitz-style, because side is read at a glance mid-draft. The tint is never alone: headers carry ◆ / ● and the words "Your team" / "Enemy team". No other page uses side tints.

**The Shape-First Rule.** Win/loss is never colour alone. A win is a round 8px mark, a loss a 7px square rotated 45° (a diamond), a remake a 2px dash, and the word ("Win", "Loss") is always present, visibly or as screen-reader text.

## Typography

**Display Font:** Barlow Condensed 600/700 (with Barlow, ui-sans-serif)
**Body Font:** Barlow 400/500/600/700 (with ui-sans-serif, system-ui)

**Character:** The condensed caps read like a game client's scoreboard and pack long Riot IDs and big figures into narrow columns; Barlow is the same family at normal width, so body and caps share x-height, figure shapes and stroke; it stays legible at 12px. Both are self-hosted woff2 (SIL OFL), latin and latin-ext subsets. (Chosen 2026-12-09 over Onest, whose wide, quirky figures clashed with the condensed caps.)

### Hierarchy
- **Display** (Barlow Condensed 700, 30px phone / 40px md+, line-height 0.95): the profile's Riot ID only, with the tag in 600 and fg-faint. Wraps anywhere so long names never overflow.
- **Headline** (Barlow Condensed 700, 24px, line-height 1.25): rank name, the big lever figure, error-state headings. Mixed case.
- **Title** (Barlow Condensed 600, 13px, uppercase, 0.1em): panel titles, buttons, tabs, navbar sections, result labels (700).
- **Body** (Barlow 400, 14px, line-height 1.45, tabular): all reading text and table values; semibold for KDA and stat values.
- **Body small** (Barlow 400, 12–13px): meta lines under values (role, KDA ratio, "2h ago", CS/min), panel asides, footer.
- **Label** (Barlow Condensed 600, 11px, uppercase, 0.1em): table column headers, menu group labels, the MVP and VALOR chips, the "Soon" tag. Never below 11px for text that carries meaning.
- **Wordmark** (Barlow Condensed 700, 52px phone / 72px md+, line-height 0.95, "tower" fg + "dive" mauve, after the tower mark): "towerdive" on Home only.
- **Home search text** (Barlow 400, 17px): the Home search box only; the navbar palette uses 14px, the phone full-screen search 16px.

### Named Rules
**The Type Scale Rule.** Sizes come only from the `text-N` tokens in `styles.css` (never `text-[Npx]`): 10, 11, 12, 13, 14, 16, 17, 20, 22, 24, 30, 40, 52, 72. At 1600px wide and up every token steps up about 7% (body 14 → 15px) so a 1920×1080 screen doesn't read small; phones, the 1200x800 desktop window and 1440 are unchanged. Sizes in this section are the base values.

**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on the body and never switched off. Every KDA, CS, LP, percentage and duration aligns in its column.

**The Two Voices Rule.** Condensed caps are for naming and counting (labels, titles, big figures); Barlow is for reading. Never set a sentence in condensed caps and never set a panel title in plain Barlow.

## Layout

**Mobile-first is mandatory.** Every UI change must work fully at a 390px phone, the desktop app's 1200x800 window and a 1440px browser, with no horizontal page scroll at any of them. Build the phone layout first and add columns upward.

- **Frame:** content max width 1440px, centred. Side gutters 16px on phone, 40px from md (768px). Vertical section padding 16px phone, 24px md+.
- **Breakpoints:** Tailwind defaults: sm 640, md 768, lg 1024, xl 1280. lg is the structural switch.
- **Site structure (SPEC §3.0):** a global sticky top navbar (56px, ground fill, bottom seam) sits on every page except Home (`/`, a navbar-free landing page built around the universal search, see Home below): wordmark left, the Champions / Tier list / Runes / Items / Squads / Live game sections (marked "Soon" until they exist), the universal search button centred in the bar, and the account menu on the right (own profile, favourites, settings). Below lg the sections fold into a menu button beside the account menu; the search fills the remaining width.
- **Profile:** header (icon with level, Riot ID, region · summary line, Update and Favourite). The summary line sits inline after the region in the 13px fg-sub meta row: key facts (role, streak, champion) in fg 600, the streak in win blue / loss pink with a ▲/▼ shape, an 18px champion icon before the champion name, the whole line in fg-faint under 10 games, each clause kept whole so the line breaks only between clauses, and "No games stored yet" (fg-faint) without games, then tabs Overview / Champions / Insights / Encounters at every width (`?tab=` in the URL).
  - **lg+:** a two-column grid, sidebar `minmax(300px, 340px)` and main `minmax(0, 1fr)`, gap 20px. The sidebar (Ranked card, the Squads panel when the account is in 1+ squads, the Duo partners panel, then the season champion list: top 7, aside "Ranked · this season", footer "Show all N" opens the Champions tab) is sticky at 72px from the top, under the navbar, only while it fits the viewport; taller, it scrolls with the page (user decision 2026-12-15). Match history fills the main column and is the hero.
  - **Below lg:** one column: rank card, the Squads panel (when the account is in 1+ squads), the Duo partners panel, then match history. The full champion list is the Champions tab. Win levers live in the Insights tab at every width.
- **Tables shed columns, not width:** the match history drops CS below sm and Items below xl; on phone the result word becomes screen-reader text and only the mark shows. The scoreboard hides items below sm, and in match history puts the two teams side by side only when its own container is 68rem+ (container query), so player names keep room. Cells use `min-w-0` and truncation so nothing pushes the page wider.
- **Rhythm:** panels stack with 16px gaps (20px at lg+). Panel header rows are 44px min; list rows pad 10px vertically and 16px horizontally.

### Named Rules
**The Role Order Rule.** Roles always appear in the order Top, Jungle, Mid, Bottom, Support: in filters, scoreboards, role breakdowns and any role list.

**The One Width Rule.** Every page body and tab uses the full frame: max 1440px centred, 16px / 40px gutters, the width of the profile Overview (2026-12-14: Insights, Encounters, Settings, Vs, game summary, champ select and admin were brought in line). No page or tab caps its content narrower. Exceptions are components with their own size, not columns: the centred Home search, the 760px share card, dialogs and popovers, error/empty messages. Text measures inside a block (`max-w-[60ch]` on a paragraph) stay left-aligned.

**The Hero History Rule.** Match history is the largest thing on a profile at every width. Nothing sits above it on a phone except the header, tabs, the rank card and (when the account is in 1+ squads) the Squads panel directly after the rank card, then the Duo partners panel (user overrides).

## Elevation & Depth

Flat. There are no drop shadows anywhere, including menus and popovers. Depth is tonal: crust ground under base panels, mantle for headers and nested content, each edge drawn with a one-device-pixel surface0 seam. State shows as a tonal step (hover to raised or raised-2, highlighted menu item to seam), never as lift.

### Named Rules
**The One Device Pixel Rule.** Every seam is exactly one physical pixel. The `--seam` width is 1px at 1x and shrinks to 0.8 / 0.667 / 0.5 / 0.334 CSS px at 1.25 / 1.5 / 2 / 3 dppx. Use the seam utilities for all rules and borders; a hard-coded `1px` border is a bug.

**The No-Lift Rule.** No drop shadow, no glow, no lift. Menus float on a seam border and a raised fill. One approved finish (2026-12-11), and nothing else: the navbar's frost once the page scrolls (72% ground, 14px backdrop blur). Popovers, the search palette and its scrim stay unblurred.

## Shapes

Gently rounded and consistent. The theme corner (`--fc-radius`, 8px in towerdive) goes on panels, buttons, inputs, menus, the profile icon and nested stat grids; each region theme sets its own (0–12px, see the Theme Slot Rule). Smaller pieces step down: 4px for champion icons and menu items, 3px for chips, tags, item icons and skeletons. Fully round only for account avatars and the rank emblem well. The loss diamond and win circle are the only decorative geometry. Champion art is scaled 110% inside its frame to crop Riot's baked-in border; a failed image becomes a dashed-seam box with the champion's initials so a CDN miss never leaves a hole.

## Components

### Buttons
Compact, caps-labelled, no lift.
- **Shape:** theme corner (6px). Heights 32 (sm), 36 (default), 40 (lg); icon buttons 36 square; icons 16px.
- **Primary:** mauve fill, crust ink text; hover 85% mauve, active 75%. One per area (Update on the profile header).
- **Outline:** ground fill with a seam border; hover turns border and text mauve. Used for Favourite, Sign in, Try again.
- **Ghost:** fg-sub text, no fill; hover raised fill and fg text. Used for full-width "Show more" rows.
- **Danger:** outline in the loss colour (ground fill, loss text, border at 50% loss over seam; hover turns the border loss). Delete, unlink, sign out everywhere; never the only way to see a state.
- **States:** 150ms colour transitions; disabled at 50% opacity; focus is the global 2px mauve outline at 2px offset.

### Chips and Tags
- **Tier chip:** the tier letter (S+, S, A, B, C, D) in condensed 700 13px, 28px min wide, 3px corner, on mauve mixed at 100 / 70 / 45 / 28 / 16 / 8% for S+ → D; crust ink on S+ and S, fg on the rest. The letter is always there, so tier never rests on colour.
- **Win-rate bar:** the figure, then a 44×6 bar (seam track, win-blue fill, 3px corner, aria-hidden). Grows from 0 over 600ms ease-out-expo on load (`grow-in`, used by every share bar: tier list, encounters, vs page, item buy share); static under reduced motion.
- **MVP and VALOR chips** use yellow for the best winner and peach for the best loser, each on a matching 15% tint, condensed caps 11px, 3px corner. Other placements: fg-sub text on a seam fill, Barlow 11px. Sits after the KDA ratio in every match row and beside every scoreboard player.
- **Low sample (no tag):** there is no "Low sample" tag anywhere (removed 2026-12-15). A stat backed by fewer than 10 games (100 for global tables) shows its plain game count and, where a list dims rows, its figures dim. When every row of a list is under 10 games (the profile Champions panel and Champions tab), nothing dims.
- **Soon tag:** fg-sub on seam, 11px, for sections and settings that do not exist yet.
- **Route loading bar (web):** a 2px mauve sliver sweeping across the very top of the window while a page or its filters load; fades in after 150ms so quick switches don't flash it. Full-width and static under reduced motion. The page being left keeps its content; only a page reloading its own data shows skeleton rows.
- **Skeletons mirror what loads:** every loading state is built from the loaded component's own grid, column headers and panel titles, with skeleton bars only where data goes (static labels, headers and filter controls render for real, filters inert). Same row count and height as a typical result, and its own phone layout at 390px, so nothing jumps when data lands.

### Cards / Containers (Panel)
The one container. Raised fill, seam border, 6px corner, overflow clipped. Static on hover: a Panel is never clickable, so its border never changes (approved 2026-12-14). A 44px flat header row in mantle with a seam beneath holds the title (condensed caps 13px) on the left and an optional faint aside (12px, e.g. "This season", "120 games") on the right. Internal padding 16px. Every list, card and empty state on a profile lives in a Panel.

### Inputs / Fields
- **Universal search (combobox):** one search for players, champions, items, runes and shards. Raised fill, seam border, 6px corner, hover seam-strong, focus mauve border (no ring). Home: 56px high, 17px text, search icon inset left, placeholder "Search a player, champion, item or rune". Navbar palette: 36px in the box, 14px text. Phone compact (full-screen search): 40px, 16px text so iOS doesn't zoom. Invalid Riot ID: loss border plus a small message panel that says what is missing ("Add the tag, like Name#EUW").
  - **Region chip:** a region picker inside the box on the left, a native select dressed as a chip (seam fill, condensed caps, ▾). It appears only once the text has `#` or a Players group is listed.
  - **Dropdown:** one flat list in rank order (not grouped), a faint type tag at the right of each row (Champion / Item / Rune / Shard / Player). The first row is highlighted. Row: 28px icon, name (600), faint meta line (champion role; item cost · category; rune tree · row; shard "Stat shard"; player region · level · rank), min height 44px. Desktop footer in faint 12px: "↑ ↓ move · Enter open · Esc close".
  - **You card** (when "This is me" is set): a bordered card first, a 44px round profile icon, caps "You", the Riot ID in condensed 20px with a faint #tag, "Emerald II · 58 LP · 54% this season", and "Open ›". Then **Recent** rows (up to 5, each with a × to remove it; the × is 44px on phone). With neither, no dropdown on focus.
  - **No match:** condensed 20px "Nothing in the brush." over a faint sentence that names the search and says to add the tag for a player.
  - **Motion:** the list fades in over 150ms with a 4px drop. None under reduced motion.

### Motion
One easing for every arrival: `ease-out-expo` (cubic-bezier(0.16, 1, 0.3, 1)). Everything is off under reduced motion (durations and delays to 0).
- **Page entrance:** page headers and every Panel (`data-enter`) rise 8px and fade in over 420ms; siblings step 45ms apart (capped at 6 steps) where the browser supports `sibling-index()`, otherwise together. It plays from the server HTML, no script.
- **Hero figures:** the champion header's win rate and games and the item/rune/shard stat strip count up from 0 over 800ms when a page opens in-app. The first server-rendered page shows its final figures (no flash of zero).
- **Press:** buttons scale to 97% while pressed.
- **Indicators:** tab underline and segmented fill slide (300ms). Expands keep 200ms open / 180ms close.

### Header art
On the champion page (behind the header and role cards) and the profile header (the owner's chosen champion + skin when customised, else the most-played champion's default splash): the champion's splash, `object-cover` (50% 22% champion, 50% 30% profile), at 55% opacity under two gradients: ground left to right (solid at 8%, 55% mix at 50%, 80% mix at 80%, solid at 98% so the right edge never cuts off) and ground rising from the bottom. Fades in over 700ms once loaded; a failed image leaves the plain ground. Decorative (aria-hidden). Item, rune, shard, tier list and vs pages have none.

### Home (landing)
- **Layout:** a centred stack, vertically centred in the viewport: wordmark, the Try line, the search box, the section links. The Riot disclaimer is the footer (faint 11px, seam top): the website's only copy. Gutters 16px phone, 40px md+.
- **Wordmark (approved mock 2026-12-14):** the tower mark (82px tall, 60px phone) left of "tower" in fg + "dive" in mauve, condensed 700, 72px (52px phone), line-height 0.95, 14px apart (10px phone). **On load** the mark dives in like the error screen's (from 40px above with a 20° tilt, one 4px overshoot, 700ms), the name fades up 6px (420ms ease-out-expo at 380ms), then the Try line (440ms) and the search block (500ms). Static under reduced motion.
- **Try line:** "Try" in fg-sub 13px, then chips (Ahri · Infinity Edge · Name#EUW): seam border, 4px corner, fg text; a hover turns the border mauve. Each chip fills the box and runs that search (on phone it opens the full-screen search with it).
- **Section links:** under the search, in the navbar's groups: condensed caps 13px fg-sub, "Soon" tags, a seam separator between groups from sm up.
- **Splash (the one exception to "no texture", approved 2026-12-11, Home only):** a random champion's splash in a random skin (Data Dragon skins without `parentSkin`, so no chromas; falls back to the default splash if the skin image fails), picked per visit on the server (`getHomeSplash` in the route loader), `object-cover object-top` across the page, behind a gradient from the ground colour at 70% opacity at the top to solid ground at 78%. No splash on any other page.
- **Keyboard:** the "/" keycap sits at the right of the empty box (hidden under 640px). "/" and Ctrl K focus the box.
- **Account corner (web, approved mock 2026-12-13):** top-right (top 32px md+ / 28px on phone, raised 2026-12-14; right 40px md+ / 16px on phone), 8px apart: the account control, then Download app. Signed out: the navbar's outline "Sign in ▾" beside the filled Download app; signed in: the account trigger (ring + name + chevron) beside Download app in outline. Below md both are 44px icon controls (outline person icon "Sign in" or the 34px ringed avatar; the download icon). Loading: the navbar's skeleton (30px circle, bar from md). Both come after `<main>` in the source so the first Tab stop is the search. Hidden entirely when nobody can sign in (api down, no providers, sign-ins closed); Download stays.
- **Desktop title bar (Home):** before the window controls, behind a vertical seam: a 28px outline "Sign in" (14px icon, no chevron) or a 32px trigger with the 26px ringed avatar alone (League client dot bottom-right).
- **Ghost cards (signed out, sign-ups open):** in the cards slot, same size and gap as the favourite cards (220px, 6px corner, 10px padding), transparent fill, dashed seam-strong border (mauve on hover), a 36px dashed-ring avatar slot on raised-2 with a faint 16px icon. "You" (fg, sub-line "Sign in to see yourself here" in mauve) and two "Star a player" (fg-sub, sub-line "Pinned here after sign in" faint). A 28px faint × centred under them (44px below md) hides them in that browser.
- **Link card (signed in, nothing linked or starred):** in the cards slot, raised fill, seam border, 6px corner, 14px × 16px padding: "Link your League account" condensed 700 18px, a fg-sub 13px line, and an outline sm button (Get the app with a download icon on the web, Open League in the app); stacked with a full-width 44px button below sm.

### Navigation
- **Top navbar:** sticky, 56px, ground fill, bottom seam; once the page scrolls past 4px it turns frosted (ground at 72%, 14px backdrop blur, 150% saturate, 300ms). Brand: the tower mark (the asset-pack mark, a mauve turret diving down, 19×26; same geometry as the favicon `favicon.svg`) then the wordmark "tower" in fg + "dive" in mauve, condensed 700 20px; below sm only the mark shows (the name stays as screen-reader text). Section links in condensed caps 13px fg-faint with a "Soon" tag, never wrapping; below lg they fold into a menu button. The search button shrinks (to 150px) before anything else does in the 1200px desktop window. Unscrolled, a region theme paints its `--fc-band` gradient behind the bar. Signed out, a seam-bordered gear button (36px, 44px below md, `aria-label` "Settings") sits before Sign in (disabled with "Can't reach towerdive" only when the api is down); signed in, Settings is an item in the account menu. The account trigger shows the primary linked profile icon (round, 30px; else the provider avatar, else an initial on accent) inside an accent ring (2px ground gap, 1.5px mauve), no rank badge (the trigger's name says "Account: Name, Emerald II"), the desktop League client dot bottom-right, and the display name from xl. Account menu (360px, capped to the window height, scrolls inside; approved mock 2026-12-13), top to bottom: the **League header** as one 56px row that opens your profile (40px round icon, Riot ID 15px semibold + faint #tag, "EUW · Level n" faint, a **phase pill**: full-round, seam border, raised-2 fill, dot + 12px phase; champ select accent tint, in game green, error loss; chevron) or, with no client account, a "League client" caps caption + phase pill + one line of what to do (+ Try again, + a My profile row); **Last game** row (history icon, label, chevron); a seam; **Favourites** (approved mock 2026-12-15): a caps label "FAVOURITES · 4 ONLINE" (count only when someone is online) with a muted 12px fg-faint "View all" right (underline on hover/focus), then up to 5 one-line 36px rows (44px below md): a 24px round icon (28px on phones) with a 14px raised-filled circle top-left holding a 9px accent tower mark (towerdive user) and a 9px presence dot bottom-right in a 2px raised ring (hollow live ring = app open, League closed; solid live = League open), name 13px semibold fg + faint #tag (truncates, never the status), rank 12px in its tier colour, status 12px fg-faint right ("In game · 14m", tabular), and a 16×28 fg-faint ⋮⋮ grip at the row end (drag, or Alt+↑/↓ on the row). Online rows sort first by activity; re-sorted rows glide 200ms ease-out (transform), and an avatar rings once (live, 900ms) when its player enters a game; both off under reduced motion. Same 16px content edge as the rows above. Empty: "Star a profile to pin it here." faint; a seam, then equal compact cards (46px, 6px gap, 15px icon beside a 12px semibold label). Desktop shows Check, Settings, Sign out. Check becomes an accent Update card in place when available. Web shows Settings and Sign out, with Admin above when applicable. The web Home footer centres the GitHub mark under the disclaimer. Signed out (desktop), the League status button opens the same popover minus Last game, favourites and Sign out. The web menu keeps a My profile row instead of the League header. Menus: raised fill, seam border, 6px corner, 240px min, 150ms fade in; items 4px corner, seam highlight, faint 16px icons.
- **Desktop frameless window & integrated title bar (approved mock 2026-12-13):** the Windows desktop app runs frameless (`decorations: false`, native Windows shadow/resize kept) with a full-perimeter one-device-pixel accent hair-ring (`48%` accent over seam + `18%` inset accent tint when focused; plain seam when unfocused; hidden when maximised). On inner pages the title bar merges into the 56px top navbar (full width, `--fc-band` surface, empty space draggable + double-click to maximise): a vertical seam + compact `←` `→` history buttons (26×24px, `Alt+←`/`Alt+→`) sit after the wordmark, and a vertical seam + soft rounded 30×26px window controls (`−` Minimise, `□`/`❐` Maximise/Restore, `✕` Hide to system tray with soft loss tint on hover) sit at the far right. On navbar-free Home (`/`) the splash bleeds to the top pixel under a 38px transparent top-scrim overlay carrying the compact mark + wordmark, `←` `→` arrows, drag space, the compact account control + a vertical seam (see Home) and window controls (`RootErrorScreen` uses the same overlay without arrows). Web renders none of it.
- **Desktop address bar (approved mock 2026-12-16):** a read-only 28px strip inside the sticky header, between the navbar row and the in-game / champ select banners (`AddressBar` in `window-chrome.tsx`). Hairline style: ground fill until the page scrolls (then transparent so the header's frost covers both), a seam above it, no field box. Left: `←` `→` Reload Home as 28×24px `rounded-sm` icon buttons in `fg-faint` (hover `bg-raised` + `fg`, disabled `opacity-50`), then the navbar's `h-3.5` vertical seam. The URL is plain Barlow `text-13` on one line with an ellipsis: origin host in `fg-faint`, path in `fg`, query in `fg-faint`. Hovering it shows `cursor: copy` and an inset seam-width accent ring at 4px corners (no glow); a click copies. Right: Copy link and Open in browser. After a copy the Copy icon becomes an **accent** ✓ for 1.5s and the "Link copied" toast leads with an accent check: mauve, not Live Green, which stays reserved for presence (One Job Rule). App-only pages show a 14px lock + "towerdive app · <page>" in `fg` with Copy / Open disabled. With the bar on, the navbar drops its arrows and the seam after the wordmark, and on Home the 38px overlay turns solid ground with the bar fixed under it and the splash starting below (66px). The header publishes its live height as `--nav-h` (default `3.5rem`); sticky filter bars and sidebars sit at `top-(--nav-h)`.
- **Search:** desktop shows a "Search…" button with a "Ctrl K" hint, 300px wide, raised fill, seam border, 36px high; it opens a 600px palette 90px from the top, centred, raised fill, seam border, 6px corner, over a 72% crust scrim (no blur, no shadow). The palette's Escape or scrim click closes it. Phone: a 44px search icon button opens the full-screen search: a back arrow, the compact box, then the list.
- **Tabs:** condensed caps 13px, 48px high, fg-faint, hover fg-sub; active is mauve text with a 2px mauve underline sitting on the tab bar's bottom seam; the underline slides to the new tab (300ms ease-out-expo). Profile tabs: Overview, Ranked, Champions, Insights, Encounters; 24px apart from sm. **Below sm** (approved mock 2026-12-16) the bar is 5 equal columns, 56px high, a 16px icon over a short 11px label (Overview, Ranked, Champs, Insights, Players), same underline. A tab may carry a **count chip** (Barlow 11px semibold, fg-sub on a seam fill, 3px corner, 5px side padding), e.g. "Encounters 15"; hidden below sm.

### Settings and theme picker
- **Page (`/settings`):** navbar, "Settings" in condensed 700 30px, then a 200px section nav (Appearance, Account, Desktop app) beside the section panels at lg (active: raised fill, fg text) or a tab row above them below lg (active: 2px accent underline). Content uses the full frame (One Width Rule). Each section is a Panel; sections are an array (`SettingsSection`) so others append theirs.
- **Theme picker:** a radio group of swatch cards in groups (label caps 11px fg-faint): Default · Champion regions · Lore regions. Cards: raised-2 fill, seam border, theme corner, 8px padding; a 64px mini app drawn in that theme (band strip with an accent pill, a panel with a win dot row, a loss diamond row and an accent bar); name in condensed 700 16px, flavour line Barlow 12px fg-sub. Selected: accent border + 1px inset accent ring + a 20px accent ✓ badge top-right. Grid: `auto-fill minmax(164px, 1fr)`, two columns below sm. Mouse hover or keyboard focus previews the theme on the whole app; click/arrow keys save it; leaving the group restores the saved one.
- **Switch rows:** label Barlow 14px semibold, description 12px fg-sub (60ch), optional hint 12px fg-faint, the app's 36×20 switch on the right; rows split by seams. A "Soon" row is dimmed to 60%, disabled, with a "Soon" tag. A row may carry a **note chip** beside the label for a requirement (plain outline: seam-strong border, condensed 600 11px fg-faint, mixed case, "Borderless / Windowed") and a **preview** picture left of the label column (the skill overlay's 96×54 thumbnail: game-ish dark gradient, ability-bar strip, an accent "Q" tile). The switch is described by the row's description + hint (`aria-describedby`).

### Accounts (dialogs, toasts, favourites)
- **Dialog (`AppDialog`):** 90px from the top, centred, 420px (460px for lists), raised fill, seam border, 6px corner, 20px padding, over a 72% crust scrim; title condensed 700 24px, body fg-sub; ✕ 36px top-right (44px below md). No shadow.
- **Sign in:** two 110px provider tiles side by side (ground fill, seam border, mauve border on hover/focus), the real Discord and Google marks at 28px over the name in Barlow 600 14px; fine print 12px fg-faint. Signed out, the profile star opens it titled "Sign in to save Name#TAG" and applies the favourite after sign-in.
- **Favourites full:** the cap dialog lists all 20 in a 260px scrolling seam box: icon, Riot ID, "added Nw ago" faint, ghost Swap.
- **Toasts:** bottom-right stack (16px in, 360px max), raised fill, seam border, 6px corner; leading avatar or spinner, title Barlow 600 14px (wraps), meta 12px faint, ghost actions (Undo, Open again, Cancel) or a ✕ when there are none (the desktop "Game over · Win on Sion" toast leads with a 36px champion icon and puts its actions on a row under the text, keeping the ✕); 6s auto-close paused on hover/focus, except the persistent desktop "Finish signing in in your browser" toast with its m:ss countdown. Inside one `role="status"` polite live region; errors get a loss-tinted border.
- **Favourite button:** outline button, ☆ "Favourite" → warn ★ "Favourited", `aria-pressed`.
- **Home under the search (2026-12-15):** everything at the 640px search width. **My profile** row (full width, raised/86, seam, theme corner, 10px 12px padding): 40px icon, Riot ID + faint #tag, a 12px faint sub-line "Gold II · 47 LP · ● 3W · Won as Ahri · 12m ago" (missing pieces left out), accent "My profile ›" right. Then up to 3 **favourite players** as equal mini cards (`grid-cols-3 gap-2`; stacked full-width rows below `sm`): 32px icon, Riot ID (truncated), rank · streak (● 4W in win, ◆ 2L in loss: shape plus colour). Empty columns are dashed **"☆ Star a player"** slots (dashed seam-strong, transparent, fg-sub) that focus the search. Signed out: the same row shapes dashed ("You · Sign in to pin your profile here · Sign in ›", then "Star up to 3 players · They show here with rank and streak · Search ›"; no hide control). Signed in, nothing linked: the My profile row shape with a dashed 40px icon slot, "Link your League account", "Open the app with League running", accent "How ›".
- **Account trigger avatar** (`TriggerAvatar`, `packages/ui/src/account/rank-badge.tsx`): the one ring + client dot used by the navbar, Home corner and desktop title bar; no rank badge (removed 2026-12-14).
- **Settings → Account:** Account panel (identity + Sign out; sub-line "Signed in with Discord and Google"), then **Sign-in methods** (a row per provider: 28px mark, name, handle or "Not connected" sub-line, ghost Disconnect or outline + Connect; the last sign-in's Disconnect is disabled with a faint "You can't disconnect your only sign-in. Connect another first.") | League accounts (native radio list = "me", Look / List as alt / Status switches + ghost Unlink as one right-aligned group that wraps under the name when narrow, faint footer) side by side from lg, then Favourites (your manual order, a ⋮⋮ grip after Remove on each row: drag, or Alt+↑/↓ on the grip; footer "n of 20"). **Settings → Danger zone** sits last on the Settings page (while signed in): a panel with a loss-tinted border and outline loss "Delete account" ("Leaving the rift?", type DELETE to enable).
- **You promo (tier list, matchups):** a Panel "Your record, next to every champion" (aside "You column"), body fg-sub, one primary lg button: Sign in / Get the towerdive app ↗ / Open League (desktop).

### Profile look (customisation, approved mock 2026-12-13)
- **Member badge:** after the #TAG in the profile h1: tower mark + "towerdive" in condensed caps 11px, accent text on a 14% accent tint, 20px tall, 3px corner. Only on a profile whose owner's Look is on.
- **Favourite row:** up to three 32px champion icons in a plain row (6px gap, no overlap, no rotation, no border, theme corner), then their names joined ", " in faint 12px. Each icon links to its champion page and carries the name as its accessible name.
- **Bio:** 14px fg-sub, max 60ch, under the meta line.
- **Alts:** an outline "N other accounts ▾" menu button in the action row; menu rows: 22px icon, name, faint "#tag · rank". Hidden when none.
- **Theme chip (visitors):** "<swatch> <Theme> theme" at the header's top right (26px, 75% ground, seam), info only; on phone the header gains top padding so it sits above the name. Swatches are ground/accent split diagonally, painted from the theme's own `--fc-*` vars via `data-theme`.
- **Edit look chip (owner):** pencil + "Edit look" in condensed caps, 32px tall (44px hit area on phone), bottom-right of the header; a static 9px accent dot until the first save.
- **Customise drawer:** 400px on the right under the navbar (raised-2 fill, left seam, no scrim, no shadow); phone: a bottom sheet 72dvh with 12px top corners sliding up. Title "Customise profile" condensed 700 24px. Fields (label caps 11px faint): Background ("Most played (default)" chip, "From your games" chips, search, a skin strip of 112px tiles with the champion name trimmed from skin names, chosen one accent-ringed), Profile theme (58px swatches, re-click unsets), **Texture** right under it (caps label left, live "60%" right; a 40px tile of the theme's header ground + motif at the current strength beside an accent Radix slider, 5 % steps, 44px tall on phone), Favourite champions (removable chips + an add search under 3), Bio (counter n/100, "Plain text, no links."), Show on your League accounts (Look / List as alt switches). Sticky footer: faint hint, ghost Cancel, primary Save. Changes preview live in the header behind it.
- **Merge dialog:** AppDialog at 560px: "Merge accounts?", one fg-sub line, two seam cards (This account ← other; arrow in accent, stacks with ↑ on phone), ghost Cancel + primary Merge accounts.

### Segmented control and filter selects
- **Segmented:** Radix ToggleGroup in a seam-bordered 6px box (horizontally scrollable with hidden scrollbar when crowded); items condensed caps 12px, 28px high, fg-sub; on = seam fill + fg. The seam fill slides between options (300ms ease-out-expo). Used for role filters (tier list, vs page), the Encounters filter, and the Match History queue filter. Roles in Role Order with "All" first.
- **Filter select:** native select dressed as a chip: raised fill, seam, 32px, faint label ("Rank") then the value, ▾ glyph; focus border mauve.

### Champions grid
- `/champions`: title + scope line, one sticky filter bar (segmented roles, segmented Tier / Win / A–Z sort, name filter on the right, full width on phone), then a grid of cards (auto-fill, 104px min: 3 across on a 390px phone, 11 at 1440). Card: raised, seam, 56px champion icon, tier chip top-right, name 13px semibold, win rate 12px in win blue (≥ 50%) or loss pink; "No games" in fg-faint without a row. The whole card is one link.

### Tier list (signature)
- One sticky filter bar under the navbar (segmented roles left, Rank / Region / Patch selects right; wraps on phone), then a lean table in a Panel: #, Champion, Tier, Win, Games, You, chevron. Rank change sits after the rank number (▲ win blue / ▼ loss pink). Rows under 1000 games are fg-faint with a Low tag. A row expands in place (mantle) to Pick, Ban, Δ patch and Counters (20px icons, win rate under each).
- The You column has a 4% mauve tint: "58% · 24g" over "▲ +5 vs avg". Without a profile set, a slim raised strip above the filters says how to set one and the column is gone.
- Desktop sorts by header buttons (aria-sort, ▼ on the active one, highest first); phone (two-line rows: rank, icon, name, chip / Win, Pick, Ban, games, Δ, You) sorts with a Sort select.

### Matchups panel and vs page (signature)
- **Matchups panel:** full width under the build, "Matchups · <role>" with a "vs… champion" box (datalist) in the header. Best | Worst columns from md, stacked on phone. Row: 28px icon, name over "games · You 3W 1L" pill (mauve 18% tint), the win rate in condensed 700 20px with ▲/▼, chevron; expands (200 / 180ms) to Gold / XP / CS @15 in signed win/loss colours and "Full matchup →".
- **Vs page:** full frame width (One Width Rule). Back link + segmented roles, then the title between both 40px icons and a 28px split bar (win blue = the champion with a round mark, loss pink = the opponent with a diamond, figures in crust ink), meta line under it. Lane @15 rows: label centred, signed figure, two diverging bars from the centre, "<who> ahead". Own games panel (big W–L, rate, Low tag, result rows) or a one-line prompt without a profile. "Build adjustments" Panel with a Soon tag.

### Match row (signature)
The Match history Panel header holds a dynamic queue `<Segmented>` filter (`All` plus each game type present in stored games, collapsing Draft / Blind / Quickplay / Swiftplay into `Normal`; hidden when ≤ 1 queue group is present) beside the filtered record aside (`N games · NW NL` in win blue and loss pink; the summary hides below `sm` when the filter is shown, and the header wraps cleanly on narrow viewports). A table row tinted 6% win blue or loss pink-red (10% on hover) with: result mark and word over the exact sub-queue label in faint 11px condensed caps on line 2 (`sm+`; below `sm` the Result cell collapses to the mark); champion icon (28px) with name and meta line (role on `sm+`, `—` on role-less non-SR modes; on phone `<sm`, the queue label folds in as `<Queue> · <Role>` or `<Queue>` alone when role-less); K / D / A in semibold over the KDA ratio and the placement chip; CS over CS/min; items (24px, trinket set apart); duration over time ago; and a chevron toggle. Clicking anywhere on the row expands it in place to a mantle detail block: the player's stat grid (damage, gold, vision, kill share, CS/min — omitting Vision to a 4-column grid on wardless maps: ARAM, ARAM Clash, ARAM Mayhem, Brawl) and items, "Against your own games" insight lines with trend arrows (replaced on non-SR modes by a quiet raised seam-bordered note that the mode doesn't feed SR Insights while Scoreboard and Encounters still track every match), and a two-team 10-player scoreboard, the player's team first: each team header has the result mark, "Blue side · you" in caps and "40 kills · 68.8k gold" (wraps on a phone), then rows with placement chips, KDA, CS, damage and items; the player's row is tinted 8% mauve; on SR, teams sort in Role Order and the lane opponent's name gets a dotted underline and a "Lane" tag, whereas non-SR teams sort by placement ascending with no Lane tag. Trend arrows are ▲/▼/– glyphs with a screen-reader label. Twenty filtered rows per page with a ghost "Show N more" row.

### Ranked tab (signature, approved mock 2026-12-16)
Full width in the profile gutters. A controls row that wraps: queue cards left (Solo/Duo, Flex: 34px tier disc in accent-ink, queue in caps, tier · LP; pressed = accent border + inset ring, `aria-pressed`; a `fieldset` named Queue; below sm two equal columns, "· N LP" wraps under the tier rather than truncating) and the 30 days / Season `<Segmented>` right. Both drive every panel. lg+: a 340px sidebar (rank headline, Season, LP per win/loss) beside the main column (LP history chart, LP by champion, Ranked form), gap 16px; below lg one column in that reading order with the chart straight after the headline (`contents` + `order`, no duplicated markup).

**LP chart.** SVG, 320px tall (220px under a 640px container). Tier bands at 9% of the tier colour with the tier name in faint caps; dashed division grid, solid tier lines in seam-strong; y labels "G II" (Master+: "N LP"); 5 date ticks. Where the line crosses a division, a dashed rule with "▲ G III" / "▼ G IV" (labels under 60px apart are dropped). Line: solid between exact game points, dashed across inferred spans. Markers carry meaning by shape as well as colour: win = blue dot, loss = pink diamond, several games = hollow square, no game / first snapshot = grey ring. 0.8s left-to-right draw-in on queue or range change (clip-path scaleX), none under reduced motion. Hover shows a 280px popover (flips at the edge): Victory/Defeat, signed LP delta, rank after (+ Promoted / Demoted), champion row with 6 items, CS · damage, date · length, "Click to open the game"; click opens the match detail dialog (760px; bottom sheet on phone). Phone: tap pins a full-width card with a 32px × and a 44px **View game** button; a vertical accent guide marks the point. Keyboard: the chart takes focus (2px accent outline), ←/→ step, Enter opens, Esc clears; a polite live region reads the point, and an sr-only table lists every point.

**Panels.** Headline: tier in headline 30px, LP and the range's record. Season: 6 cells (11px faint label over a 20px figure; "—" with sr-only "Not tracked yet"). LP per win / loss: two signed figures (win blue / loss pink) + sparkline + a one-line trend note ("rising: +19 → +22"). LP by champion: climbing | dropping lists. Ranked form: streak, last 10 marks, best / worst day cards. The three LP panels need exact per-game LP and are left out without it. States: skeleton per panel; unranked; too few points ("One point so far" + "Your line starts after your next ranked game."; then a play hint: web "Play with the desktop app open…" + a "Get the desktop app" link, the app "Keep the app open while you play…" with no button); 30 days with no games.

### Champions tab (signature, approved mock 2026-12-14)
Full width in the profile gutters. A filter row that wraps: role buttons left (All Top Jng Mid Bot Sup; 32px high, 36px on phone, seam border, condensed caps 11px faint, pressed = seam fill + fg; a `fieldset` with a hidden legend) and the queue `<Segmented>` right (All ranked / Solo/Duo / Flex / Ranked 5s). Then **three hero tiles** (the 3 most-played under the filter; one per row on phone): raised, seam border, 14px padding, 48px champion icon, name condensed 17px bold, "N games · **WR%**" 13px, "3.12 KDA · 7.8 CS/min" faint 12px ("KDA —" without stats). Then the **stats table** in a raised panel with no header row of its own, scrolling sideways inside the panel: mantle 36px header in condensed caps 11px; rows: rank number (faint 12px), 28px icon, name (links to the champion page) over role, Games, **split W/L bar** (18px high, 3px corner, win blue 70% segment with "NW" in crust ink, loss pink 70% segment with "NL", win share clamped 18–82% so both counts read, % under in 12px, fg-sub under 50%; `role="img"` "N wins M losses"), KDA ("3.12 KDA" 600 over "6.1 / 4.2 / 7.0" faint, deaths in loss pink), CS, CS/min, Damage, Gold (per-game, compact "24.1k"), Double/Triple/Quadra/Penta totals (a faint 0). Every numeric column but the multikills sorts (a button in the header, `aria-sort`); the sorted column's header and cells get a 7% mauve wash and a mauve ▼/▲. "—" (faint) where the source gave no stats; those rows sort last both ways. Low sample: the cells' main figures in fg at 62% (faint sub-text keeps its own colour so it stays AA; decided 2026-12-14). A Total row (games, win rate, KDA). Re-sorting and filtering slide rows to their new place (FLIP, 180ms ease-out; none under reduced motion). **Phone:** one raised card per champion (40px icon, name, "Role · N games" + tag, the W/L bar right, then a seam-topped strip: KDA, CS/min, Damage, Pentas with condensed caps 11px faint labels). **Empty queue:** a centred panel "No Flex games this season." and a primary button "See Solo/Duo (142 games)"; an empty role offers "See all roles". Loading: the role and queue filters (inert), three hero tile skeletons and 8 table rows under the real column headers (cards on phone).

### Win lever row (signature)
A collapsible list row in the Insights tab: label and sample line on the left, the big figure (headline 24px, win rate or W–L) on the right, chevron last. Expanding (200ms ease-out-expo, 180ms close) shows the proving games as compact result-mark rows in mantle.

### Encounters tab (signature)
Full frame width like Overview (One Width Rule). **Top 3 tiles** first (1 column on phone, 3 from md): raised tiles with a seam border, 12×14px padding, a faint caps 11px label (Most played with / Most faced / Best duo), a 36px summoner icon (initial square fallback) beside their Riot ID with a 16px rank emblem + fg-sub 12px rank under it (faint "Rank unknown" when none), then their champions (24px icons) and a fg-sub 13px line ("7 games · 4W 2L", "4W 1L together"); a tile without a candidate is dropped, the strip hides when none has one. Then an "Encounters" Panel whose header holds a **segmented filter** (All / With / Against): seam-bordered group, 6px corner, condensed caps 12px, 28px high, fg-sub; pressed = seam fill + fg text; Radix ToggleGroup, arrow keys move between options. The list is a compact table (6px row padding): Player (24px summoner icon, or their initial in a seam-bordered mantle square when no source gave an icon; Riot ID in fg 600 with the #tag faint, truncating, a button that opens their profile and underlines on hover) · Games (condensed 16px bold, right aligned, a faint 11px "games" or "incl. N remakes" under it) · With · Against · Champions (three 24px icons + faint "+n") · Last seen (faint 12px "3d ago"). Below md it sheds Champions and Last seen and fixes the columns at 1fr / 56 / 80 / 80px. A footer row in mantle reads "Read from N stored games · this + last season" (plus "· top 50 of N shown" when capped). Empty states (no games, no repeats, empty filter) are a centred condensed 20px heading over a 46ch fg-sub sentence that explains the 2-games rule; the filter and footer stay.

**Win-rate bar:** the owner's win rate as "71%" (Barlow 600), a 44×6px bar on a seam track with a 3px corner, win-blue share then loss-pink share, then a faint 12px "5–2" carrying the real W–L (screen readers hear "5 wins, 2 losses"; the bar is aria-hidden, so colour is never the only signal). No decided games on that side → a faint "–". Below md the bar wraps under "71% 5–2".

### Duo partners panel (approved mock 2026-12-15)
Profile sidebar `Panel` titled "Duo partners", no aside (`packages/ui/src/profile/duo-partners-panel.tsx`). Each row is one button (hover raised-2) that opens the partner's profile: a 36px profile icon (initial on raised-2 when none) with the real rank emblem as a badge on its bottom-left corner (30px emblem box ≈ 20px crest, rank name + LP as its accessible name; none when rank unknown), the Riot ID (13 semibold, `#TAG` faint, truncated with a title) over "N games together" (12 faint, tabular), and a 92px right-aligned record: win rate (13 semibold) + "9W 5L" (12 faint) over a 6px split W/L bar (win/loss segments sized by count, 2px gap, `role="img"` "9 wins, 5 losses"). A full-width strip indented to the name column (46px) holds the top 3 champions as 22px icons (name as tooltip) and a "+n" pill (raised-2, seam, 11). Under 10 games together the win rate and bar drop to 60% opacity; the count always shows. Empty: one 13 fg-sub line, "No regular duo in your last 20 ranked games."

### Squads (signature)
Shared across web and desktop (`packages/ui/src/squads/`); admin squad views use the same components (see Admin panel). **No "Low sample" tags (none site-wide):** on Squads, figures backed by fewer than 10 games are dimmed (`fg-faint`) and show their plain game count.
- **Squad page (`/squad/<slug>`):** at `lg+`, a sticky 300px left **Roster** sidebar (icon, Riot ID, role, win rate together + W–L per member) beside the right column stacking Pairs, Members, Lineups + Modes, Champions, and Recent games. Below `lg`, one scroll in the same order with no Roster panel (the Members table carries it).
- **Hero & inline filters:** a full-width hero band at the top of `<main>` (same shell as the profile header: `--fc-header-ground` backdrop + the motif at the squad's texture strength, bottom seam), wearing the squad's theme (`setVisit(squad.theme)`, restored on leave). With a header splash: a **region-tinted duotone** over the champion+skin splash (58% image, accent-tinted 125° wash + ground bottom fade, the motif under that wash at the squad's texture strength; `SplashBand duotone`). Identity lockup: **64px squad icon in a 2px accent frame**, a solid accent **`[TAG]`** badge (`bg-accent text-accent-ink`, condensed 15px) before the display 30/40px name, meta ("EUW · N members · by Owner · updated N min ago"), tagline, and actions (primary `↻ Update all`, `⋯` menu: owner Edit squad/Delete, member Leave, visitor none; no Share button). Visitors see the `<ThemeChip>` top-right when the squad has a theme; the owner gets the profile's **Edit look** chip bottom-right (accent dot until the first look is saved). Then a cheeky 16px lead line and a **figure strip** of 4 figures in Barlow Condensed 700 30px (Games · Record with win-blue W and loss-pink L · Win rate · Best pair with % and "A + B"; 4 columns desktop, 2×2 on phone), plus a 5th **Signature picks** column (up to 3 stacked rows: 20px champion icon + 12px name, each row linking to the champion; 44px tall on phone) when set. On filter change the 4 figures animate with `CountUp` (600ms ease-out-expo; off under reduced motion; first server render shows final figures). Below a seam inside the hero (scrolls away with it): **Lineup** checklist dropdown (`Lineup 2+ members ▾`: size presets 2+..All, member checklist, "Exactly" switch), queue `<Segmented>` (All + queues present), and a Season filter select. All filters live in the URL (`?with=&exact=1&q=&season=`; defaults omitted). The owner's default queue/season preset applies when the URL has no `q` / `season` (a faint "· Default preset: …" hint follows the filters); an explicit param, even `q=ALL`, wins.
- **Edit look drawer (owner):** the profile Customise drawer shell (400px under the navbar, 72dvh phone sheet, live preview behind incl. the draft theme; Cancel/Esc asks before discarding). Fields, shared with the profile form: diagonal theme swatches (17, re-click unsets), the **Texture** slider under them, header background (None default, squad's most-played chips, champion search, 112px skin strip), **Clan tag** (2–5 letters/numbers/symbols, e.g. `///`) beside the compact **Default filter preset** (Queue + Season selects), **Signature champions** (up to 3), then **Squad icon**: Auto + members' icons + 6 Clash crests in a quick row, and "Browse all League icons…" opening 4 searchable sets (Curated, Members, Champions, Items & Runes = items, keystone runes, summoner spells; Data Dragon art only, lazy-loaded). Edit squad (`⋯`) keeps name, tagline, members and roles.
- **Pairs:** ranked list with bars (best → worst): rank number (row 1 gets a seam "Best" chip only at 3+ decided games), two 26px profile icons, "A + B", game count (hidden `< sm`), win-rate figure + 44×6 bar + W–L, and a `›` chevron. Top 6 with a "Show all N pairs" footer; tapping a pair filters the whole page to those members and updates the URL.
- **Members:** table with Player (real Riot profile icon + Riot ID) · Role (owner tag, plus a warn "Plays X" chip when the auto role from squad games differs) · Games · Win rate (bar hidden on phone) · KDA (`sm+`) · Champions (3 icons, `sm+`).
- **Lineups + Modes & Combos + Enemies:** two side-by-side panels each (stacked `< md`): **Lineups** (avatar stack, "Everyone" or "A + B + C", games, win-rate row, top 6; tap-to-filter) beside **Modes** (queue name, games, win-rate row); **Best combos** (two champion icons + "X + Y" + win rate) beside **Toughest enemies** (faced 3+ times, "vs X", games, win rate).
- **Recent games:** result above the full queue name, 6% win/loss tint, duration and age at right. Each 32px champion portrait sits beside the match role (icon and label), player name and K/D/A. Align known lanes Top through Support in five columns where space allows. Wrap to two columns on phones. Expand directly to the scoreboard with the squad side first and labelled Squad. No individual selection, personal stats or comparisons. Show 20 games per page with “Show N more”. A new squad with no games together shows a cheeky empty panel ("No games together yet", condensed 20px + Update all) beneath the hero.
- **My squads (`/squads`):** "My squads" h1 + primary `＋ New squad`, caps label "Your squads … n/5" over a card grid of owned squads plus dashed `＋ New squad` slots up to 5, then "You're in" member squads (card: scoped to the squad's `data-theme`, its splash full-bleed at 62% under a dark 110° ground scrim, accent-tinted border, 40px icon, accent-tinted `[TAG]` pill + condensed 18px name, meta, 6-avatar stack + `+n`, win rate + W–L). Signed out: pitch + primary "Sign in to make one" beside a dimmed sample squad card (`aria-hidden`).
- **Editor drawer:** 400px right drawer under the navbar (`raised-2`, left seam, no scrim); phone bottom sheet ~78dvh with 12px top corners; live preview behind. Region-scoped player search + "You often play with" suggestion chips from Encounters, auto/override role menu (Role Order + Auto; warn tint when set by owner), auto owner icon with "Change" member-icon picker, owner Delete (danger) at bottom of body, sticky footer (hint, ghost Cancel, primary Save).
- **Navbar, Profile & Admin:** **Squads ▾** one-item section group dropdown on desktop (owned + member-of rows + "All squads ›", or pitch panel when signed out / empty) and a Squads row in the mobile Sections menu. **Profile Squads panel** (rows scoped to each squad's `data-theme`: 28px icon, `[TAG]` pill + name, member count, win rate + W–L, and a faint right-side splash fade when the squad has a header splash) sits in the `lg+` sidebar under the rank card and directly after the rank card above match history below `lg` (hidden when in no squads). **Admin** (web and desktop, People → Squads): searchable/sortable table with `⋯` menu (two-line rows on phone), `/admin/squads/$id` detail page (rename, transfer owner, members, audit, danger zone), and compact Squads rows on admin user detail.

### Item, rune and shard pages (signature)
Shared shell: the entity header (icon, name condensed 700 30px phone / 40px md+, one meta line 13px fg-sub (item: "cost · rarity · category"; rarity is the shop tier Legendary / Epic / Basic / Starter / Boots), the game's own description as plain text with bold stat values), then the three big figures.
- **Layout:** lg+ is a 340px sidebar (header, figures, build path) beside a main column (buy-slot chart, top champions). Below lg one column in that order.
- **Stat strip:** win rate, pick share and games as condensed 700 30px figures. Under the win rate, "▲ +1.2 vs avg" (or "▼ −1.2 vs avg") in win blue / loss pink with the shape; hidden when the delta is 0. Under 100 games the figures dim and carry the "Low" tag.
- **Win rate by buy slot (item):** a column chart, five columns (1st–5th), the win rate above each, the slot label under it, then "games · bought at" in fg-sub. The best slot is win blue with its figure printed (never colour alone; "best slot" is screen-reader text). "—" when there is no buy time. Panel aside: "Emerald+ · <patch>" (the newest stored patch; "Emerald+" alone before one is stored).
- **Build path (item):** a "Build path" Panel: From (component icons with names and costs) → this item (40px) → into (or "Finished item"). The arrow is a lucide arrow icon. Every icon opens its item page.
- **Same-row runes (rune):** cards in one row, one per rune: icon, win rate, name, "pick · games". This rune has a mauve border; the others open their page.
- **Shard table:** Offense / Flex / Defense rows with Shard row, Win, Pick, Games. A row where the shard can't be taken reads "Not offered in this row".
- **Most built on:** a Panel (aside "Top 10 · Emerald+") with a table: Champion (icon, name, role under) · Win · Games. Each row links to that champion's page at that role. Under 100 games a row is dimmed with a "Low" tag.
- **States:** no games → the static info stays and one Panel reads "No games stored yet"; Data Dragon or the api down → a panel with "Try again"; unknown id → not found.

### In-game skill overlay (desktop, approved mock 2026-12-14)
A badge drawn over League in a transparent, click-through, full-monitor window, centred 18.1% of the screen height above the bottom edge (just above the ability bar), shown only while a skill point waits. Sized from the screen height: tile = 5.4% of it, clamped 40–80px (58px at 1080p); every other size is a multiple of tile ÷ 3.2. Like the share card it scales with the screen, so it is exempt from the Type Scale Rule. **Surface:** raised panel, 1px seam-strong border, no shadow, corner 0.6 units. **Keycap tile:** the key letter in Barlow Condensed 700 on accent with accent-ink text (R: warn yellow, the One Job exception); no ability art. Beside it "Level Q" in condensed 700 (≈22px at 1080p) over "Max Q › E › W" in Barlow fg-sub, the max line only until level 3; a tiny fg-faint tower mark (≈10px) top-right. **Motion:** slides up out of the bar (3 units + opacity, 240ms ease-out), a breathing accent outline (fades out and back over 2.4s) while the point waits, disappears at once when spent (no exit animation); reduced motion shows it at once with a static ring. Decorative: `aria-hidden`, nothing focusable.

### End-game summary (desktop, signature)
`/game/summary`, built to the approved mock (2026-12-12). No page header: the **share card** is the header, centered at 760px max from md, full width on a phone, with the **Copy image ▾** split button (mauve; menu: Copy image, Save PNG…) under it.
- **Share card:** drawn at 1080×900 and scaled to fit (the PNG is exactly that size). It is an image, so it is the one place exempt from the Type Scale Rule (px sizes at 1080 scale) and the Tabular Rule (proportional numerals, as in the mock); screen readers get one sr-only summary instead of the card's text. Splash on top (the skin you played, `object-cover` 50% 20%, under a ground gradient rising from the bottom, in the region theme's ground so it fades into the band with no edge), a 1px seam, then the stats band on the plain ground. Wordmark top-left, date top-right; the result word in Barlow Condensed 150px (Victory win blue, Defeat loss colour; Arena "● 3rd"; line height 1 so descenders clear the line below) with a warn-tone multikill chip at its right (34px caps, "Quadra kill"; triple and up only) over "Queue · m:ss · Skin"; Riot ID 38px with a 64px rank emblem, "Platinum II · 88 LP" (prefixed "Promoted to" in win blue / "Demoted to" in loss colour when the LP change crossed a division or tier; not within Master+), the LP change in win/loss colour and an MVP, VALOR or placement chip at the right; a 120px KDA with "6.5 KDA ratio"; five stat cells (caps label, 40px value, faint sub) in a 3-column grid; items 72px with the trinket set apart. The whole card wears the champion's **region theme** (`data-theme`, static champion → region map, unaffiliated → Runeterra). Numbers are proportional, not tabular.
- **Entrance:** splash wipes in (700ms), the result word stamps (450ms at 250ms), the band fades in (400ms at 400ms); under reduced motion it simply appears. The export strips the animation.
- **Debrief:** a 24px Barlow lead line in a duo partner's voice plus a sub-line, then lg+ two columns: **Win levers** (This game ✓/✗ | Lever | You win % with bar + W–L) beside **Vs your games** (five big-figure cells: CS/min, Deaths, KDA, Damage, Vision, each "▲ usual 6.8" vs your games in that role, or all games when the role has under 10) over **Met before**; the **Scoreboard** full width below. One column on a phone. Sections crossfade in 140ms apart once match data lands.
- **States:** waiting = a card-sized skeleton (1080/900 aspect ratio) with the Copy image split button hidden until stats land, plus skeleton debrief panels, `aria-busy`, and a polite "Match data loaded" when it lands; failed = the card and Copy image button appear with one Win levers panel "Couldn't get the full match" + Try again; non-Rift modes = card + Copy image and one panel saying the mode has no debrief; no game yet = an empty-state panel.

### Champ select companion (desktop, signature)
`/champ-select`, built to the approved mock (2026-12-17 rework), components in `packages/ui/src/client/champ-select/` (`hero.tsx`: `LaneHero`; `parts.tsx`: `Rec`, `PhaseStepper`, `Slot`, `TeamPanel`, `RoleSelect`, `CompBand`; `model.ts`: `laneVerdict`).
- **Frame:** phase stepper (three equal raised cells, current one solid mauve with accent ink, done ones "✓"), the **duel hero**, the **comp band**, then two columns: the action zone (fluid) left, your team over the enemy team (340px) right. Under 1000px everything stacks: action zone, your team, theirs.
- **Duel hero (verdict headline):** raised panel; 24px icon rails at both edges (hidden under 1000px); you left and your lane opponent right, 72px tiles (56px under 1000px, 48px on phones), names 40px Barlow Condensed as text (30px narrow) with a 12px meta line ("You · Mid", "Their mid"), an sr-only "versus". The centre column (≤420px) stacks: the **verdict** (30px, from the gold @15 lead: ≥ +250 "▲ You win early" win blue, within ±250 "● Even early" plain, ≤ −250 "▼ They win early" loss pink), your record vs them and your champion's win rate in the matchup (caps label over a 17px `NUM`), three **diverging bars** (Gold / XP / CS @15: a zero line, the fill grows right in win blue or left in loss pink, half the track = 500 gold / 400 XP / 20 CS, "▲ +n" / "▼ −n" at 15px), the sample ("4,985 games · EUW · All ranks") right under them, then the tip line ("Syndra's your lane. Even early. Play your game. You're 3–5 here.", your record only if you've played it). No gold @15 → no verdict or bars, the record-based line instead. A seam-topped footer carries "Ahri vs Syndra →"; the opponent's name and tile link to the same vs page. On phones the names row comes first and the centre drops under it.
- **Hero states:** no opponent yet → "Not out yet" with a dashed tile, the centre shows "Waiting on their mid", your record on your champion and its win rate in your role, and the not-out line. Loading → `aria-busy`, skeletons sized like each figure and the bar rows kept, so nothing moves. Stats down → every figure reads "–", the napping line + Retry sit in the tip slot, never "No games yet".
- **Comp band:** one raised panel, five columns (AD, AP, Frontline, CC, Engage; 3 + 2 on phones), each a caps label over a ◆ meter for you in win blue and a ● meter for them in loss pink (five 10×7 pips); "–" until they pick. No levels, no icons, never a win prediction.
- **Team sides:** `TeamPanel` header tinted win blue (yours, ◆) or loss pink (enemy, ●) at 14% with a 3px inset edge at 40%: the One Job Rule exception above. Rows run full width with seams between; your own row sits on raised-2 with the "You" tag.
- **Your team rows:** 32px icon, champion 600 + tag, a 12px faint "Role · Locked" line with the warn "Off-role · mostly mid" tag on the same line (never wrapping), the champion's global win rate small (12px), faint and tabular at the end. No tier chip.
- **Enemy team (Scout merged in):** icon, name, an outlined mauve "Your lane" tag, the role as dotted-underline text (a native select dressed as text, so click or keyboard opens the roles; "Reset to guess" once overridden), "You W–L" at the end. "Countered by" 20px icons + win rates show only during your pick turn (approved under the 24px target rule, 2026-12-17). Unrevealed enemies are "Picking…" rows with a dashed slot and their open role.
- **Action zone:** the bans strip ("Your bans" 26px greyscale icons with a loss-pink slash │ "Their bans", "–" when none), then the phase modules: ban → ban suggestions + picks, pick → picks + build, locked / finalize → build.
- **Suggestions:** three rows each (ban and pick; picks numbered), one fact per row (your record, the matchup, or tier · win rate), the shared reason once in the header aside ("No enemy picks yet · ranked by your pool + tier"). The panel you act in turns its header mauve (22% accent tint) with "● Your turn", and its first Hover becomes the primary button. Hover never locks.
- **Build card:** header "Build · Ahri Mid" with the auto-import chip ("● Auto-import on · runes, items, spells" with a live-green dot, or "Auto-import off · Turn on" linking to Settings) and "Full page →"; variant buttons (key 1–3, keystone, name, win rate · games); runes left (plain summary, no card inside the card, then the tree); spells / start / boots, the core path, and 4th item / 5th item / Situational as label + three inline options (icon, win rate, games). 12px text floor throughout.
- **Figures:** records, win rates and @15 values are Barlow Condensed bold tabular (`NUM`, 17px); every better/worse cue carries a glyph (▲▼●, ◆●).
- **Motion:** a champion locking in slides its row 24px in from its side over 300ms (Motion, ease-out); rows already there on open don't move; off under reduced motion.
- **States:** skeletons where your own games will land, "Stats are napping. Your client is untouched." + Retry when the api fails, the duo-partner empty lines for no lane opponent / no build, and a centred "Not in champ select" (or the client error) outside champ select.

### Error screen
`ErrorScreen` / `RootErrorScreen` (`packages/ui/src/components/error-screen.tsx`), built to the approved mock (2026-12-12). The router default for errors, unknown URLs and offline on web and desktop; per-page error panels (`StatsMessage`) stay for in-shell failures. Both build on `CenteredMessage` (`packages/ui/src/components/centered-message.tsx`): mark, condensed headline, 46ch fg-sub body, then actions as direct children; `size="md"` (20px heading) for the in-shell `StatsMessage` panel, `size="lg"` (24px headline) for the error screen.
- **Layout:** navbar, then a centred 480px column (72px from the navbar from md, 40px on phone). Text centred.
- **Mark:** the tower mark at 44px, mauve, drops in from 40px above with a 20° tilt, overshoots 4px and settles (700ms, once; static under reduced motion). The overshoot is the one approved bounce in the app (Home's wordmark mark reuses it).
- **Type:** headline condensed 700 24px, mixed case, cheeky ("You facechecked a bug", "Nothing in this brush", "Lost connection", "Stuck on the loading screen"); body Barlow 14px fg-sub, 46ch, plain and exact.
- **Actions:** one centred row: Try again (primary, rotate icon), Go home and Go back (outline). Below sm they stack full width at 44px. 404: Go home primary, no Try again. Offline: the primary reads Try now. Go back only with in-app history.
- **404 search:** a 44px field (raised, seam, 16px text, search icon, max 420px) above the actions; focus or click opens the universal search palette.
- **Offline:** "Retrying in 8 s…" (13px fg-faint) under the body counts down and retries, backing off 8 → 15 → 30 s; "Waiting for your connection…" while the browser is offline; the `online` event retries at once.
- **Details (error, root crash):** a collapsed native "Show details" (13px fg-faint, 44px tap row on phone), opening to a raised-2 seam box in mono 12px (message, route, surface + version, ISO time; stack in dev builds only), max 320px tall, then a ghost "Copy details" (shows "Copied" 1.5s; without a clipboard it selects the text).
- **Root crash:** no navbar or providers, centred on the ground: 36px mark + "tower**dive**" wordmark (30px), headline, body, Reload (full page load), details.
- **Motion:** mark, headline, body, retry line / search, actions and details fade up 6px in turn (`fc-stagger`: 240ms, 40ms apart). None under reduced motion.
- **A11y:** headline is the page `h1`; the column is `role="alert"` (error, offline, root) or `role="status"` (404), non-atomic so the countdown (aria-hidden) and "Copied" never re-read it.

### Admin panel (web and desktop)
Private `/admin` (`packages/ui/src/admin/`), the same views on the web and in the desktop app (`apps/desktop/src/routes.tsx` mirrors the web routes), built to the approved mock (2026-12-12). Same tokens and Panel as the rest of the site; nothing here is for players.
- **Shell:** the site navbar, then a sticky grouped sidebar (Monitor: Overview, System, Crawler, Sentry, Visitors / People: Users, Squads, Audit log / Configure: Settings, Releases) with a footer line "Site vX · Desktop vY". Current item = accent tint + accent icon, no side bar. On phone the sidebar becomes one native section `<select>` (16px text) at the top of the content.
- **Live status line:** "Live · refreshed N s ago · every 5 s" with Pause on Overview, System and Crawler. Polling stops while paused or the tab is hidden.
- **Figure + sparkline panels:** big condensed figure, one detail line, a 30-day Recharts sparkline under it with a hover popover. Figures count up (600ms) when they load or change on Overview (`CountUp`); off under reduced motion.
- **Charts:** Recharts 3 through `ChartContainer` (`packages/ui/src/components/chart.tsx`), themed only from the theme tokens (`--color-*`, i.e. `--fc-*`): accent bars/areas, win blue ok and loss pink-red failed, seam grid and axes. Daily bars: last 7 days solid, older faded, peak bar labelled. Every chart has a popover with the exact figures, an `accessibilityLayer` for keyboard step-through and a text summary under it. Charts are lazy chunks, so the champion page and admin load Recharts only when a chart is on screen. The champion trend chart keeps its look on Recharts (dashed 50% line, patch lines, end dot and label).
- **Status = icon + word:** OK (check), Needs you (warning), Failing (x), Off (ban); never colour alone.
- **Danger zone:** a Panel with a full loss-tinted ring (no side bar), header "Danger zone", `danger` Buttons. Hidden for admin users (one-line note instead). Delete opens a dialog with real counts and a type-the-name field; Delete stays disabled until it matches. Unlink uses the same dialog without typing; Sign out everywhere is a plain confirm.
- **Tables:** dense, sortable headers with `aria-sort`; on phone rows become two-line rows. Row actions in a ⋯ menu that escapes the table overflow (popover).
- **Audit log:** day-grouped sentences ("14:06 · **You** turned off source **xdx.gg**") with a faint old → new line.
- **Settings save:** each panel shows "Unsaved changes", Discard and Save once edited. Save fires a toast "<Panel> saved" with Undo and a draining bar over 10s; Undo re-saves the previous values and logs it.
- **Site banner strip** (`packages/ui/src/components/site-banner.tsx`): full width under the navbar on web and desktop, a 14% tint of accent (info) or warn over the ground, icon, text, optional link, dismiss ✕ (stays dismissed until the text changes).
- **Maintenance screen** (`packages/ui/src/components/maintenance-screen.tsx`): the error screen's layout (navbar, centred wrench mark, "Down for maintenance", message, Try again), shown to everyone but admins.
- **Copy:** cheeky empty and error states ("No one's signed up yet. Quiet lane."), but errors still say what failed and offer Try again.

#### Crawler
`/admin/crawler` (`packages/ui/src/admin/crawler.tsx`, pure wording and tick logic in `crawler-logic.ts`), Monitor group after System with the Radar icon; approved mock 2026-12-17. Top to bottom:
- **Head:** "Crawler" with the aside "Riot match-v5 · Emerald+ · 15 platforms", then the live line (5 s, Pause). Four figure tiles (2 columns on phone, 4 from lg): Matches today ("15 platforms · since 00:00 UTC"), Kept ("2 patches · 16.23 and 16.24"), Players in pool (compact, "Emerald IV to Challenger"), Crawler primary (Global builds %, "of champion + role, Global").
- **Platforms panel:** the header aside is the tier legend (Challenger, Grandmaster, Master, Diamond, Emerald in the fixed `TIER_COLOUR` palette). Under it a segmented host tab row (Americas 4 / Asia 2 / Europe 5 / SEA 4 platforms: Americas NA1 BR1 LA1 LA2, Asia KR JP1, Europe EUW1 EUN1 TR1 RU ME1, SEA OC1 SG2 TW2 VN2; each tab shows its count; `role="tablist"`, arrow keys, a warn triangle plus screen-reader "needs you" on a host holding a platform that needs you; the tab is in the URL as `?host=`; default = the first host with a problem, else Americas; switching closes the open row). Phone: a full-width 4-column grid, 40px buttons. The table shows one host: Platform (chevron button `aria-expanded`, bold code, faint name), Status (icon + word: OK, Needs you, Paused), Today, Kept (compact), Pool by tier (110×8 stacked bar in the tier colours, `role="img"` naming every tier count, then the total), Ladder sync (time + faint age), Queue (waiting + active), Errors 24 h (0 faint, 1 to 5 a warn triangle, over 5 a loss cross) and a 32px `⋯` menu (44px on phone). The row opens in place on a raised-2 band, two columns from 900px: a tier table (Players, Crawled today, Oldest crawl) and Schedule (last sync, next sync or retry, queue) over the last five error sentences with `×n` ("None. Clean run." when empty). `⋯`: Pause crawling `CODE` (Resume when paused), Sync ladder now, Retry failed (n) (off at 0; both stay on for a paused platform and the api's 409 becomes a toast: "EUW1 is paused. Resume it first."); each goes through `ConfirmDialog`, then a toast, and is audit-logged like Queues on System. Phone rows are two lines: code + name with status and `⋯` stacked at the right, then today, kept, a 64px pool bar + total, "n errors" and the sync age.
- **Riot budget · per host:** a gauge per host (96px ring on the seam track, crawler arc in accent then on-demand in fg-sub, a dashed tick at the 70 cap, used of 100 in the middle, `aria-label` with all three numbers) beside the host name, its platform codes and a Crawler / On-demand / Free legend, then a 24 h stacked area trend (Recharts, lazy chunk: crawler under on-demand, dashed line at 70, Y ticks 0 / 70 / 100, X ticks first hour / middle / "now", popover "HH:00 · crawler n, on-demand n calls / 2 min (hour average)"). One column on phone, two from 700px, four from 1280px. The note under it adds "<Host> is busy, so the crawler is yielding there." when crawler + on-demand pass 80.
- **Coverage · crawler primary:** two groups (Builds + tier list, Matchups) with a bar per tier-list region (Global, EUW, EUNE, KR, NA), the bold share and a faint `n/total` of rows with 200+ crawled games.
- **States:** loading = the live line, four tile skeletons and six row skeletons under the real Platforms header (no host tabs); error = the live line and `ErrorBlock`; before the first ladder sync = `EmptyBlock` (radar, "Nobody's been scouted yet", when the first sync runs); Redis down = a line above the host tabs, `—` counts, "No 24 h trend while Redis is down." and the `⋯` menus off.
- **Overview tile:** a fifth figure after Health, "Crawler" with a ghost "Crawler →" link at the right of the label, matches crawled today (counts up), "matches today · " + the worst state in warn ("RU needs you", "+N more") or "N platforms OK" (+ " · 1 paused"), and a 30-day crawled-per-day sparkline (warn when a platform needs you). Two columns below lg with the tile spanning both, five columns from lg.

### Role icons
Use the shared `RoleIcon` from `packages/ui/src/components/role-icon.tsx` beside a visible role label when lane recognition helps. The five [League position glyphs](https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/svg/) inherit the label colour. Place the 16px icon 4px before the text. The icon is decorative. Omit both when the match role is unknown.

### Icon links
Item and rune icons that open their page (champion page build and rune panels, match rows, scoreboard): a pointer cursor, a 2px mauve outline with a 2px offset on hover and focus, and a small name tip above (raised fill, seam, 12px) on hover or focus. The name is the accessible label. On phone the hit area is 44px tall and the icon's width plus 2px a side, so packed icons (match-row items) don't overlap; approved 2026-12-11. Dense match rows keep these out of the tab order.

### Insight sections
**Ranked card** (Overview sidebar, approved mock 2026-12-14): one "Ranked" Panel, a column per queue (Solo/Duo, Flex) split by a 1px seam. Each column centred: an 84px raised-2 emblem well (72px emblem), the queue in caps 12px faint, the tier in headline 20px, "LP · win rate" 13px fg-sub. Unranked: a faint "?" in the well, "Unranked" in fg-sub, "—". Ranked 5s gets no column until a source gives its rank.

The Insights tab opens with the queue filter (the Season card moved to the Ranked tab, 2026-12-16).

Then, in this order, all full width unless noted: **Playstyle radar**, **Win conditions** (a table of Deaths, KDA, CS/min, game length and first-drake share, one column for wins with a blue round mark, one for losses with a red diamond, and a plain signed Gap column), **Lane matchups** (Best | Worst columns from md, stacked on phone; rows open to their games like a lever row, big figure = win rate, W–L under it), **Champions & roles** (a faint line under the header says it counts every Summoner's Rift queue; one lever-style row per role in Role Order, the most-played role open to its champions, five shown then "Show all N", each champion opening to its games), then **Side split** beside **Patch drift** from md, then **Habits & form**, and **Win levers** last. Side split is two cells, each a caps side label with a 2px-corner blue or red square, a 30px figure and the W–L line. Patch drift is a column chart of win rate per patch, oldest to newest left to right, with KDA and games under each; each column is a button that turns mauve and opens that patch's games under the chart (a faint "Tap a patch to see its games." hint until then); with one patch it is a lever-style row that opens to its games plus a note that there is nothing to compare yet. Habits & form leads with the current streak ("W1", 30px, win/loss colour plus the letter), the last 10 result marks, a three-cell stat strip, then column charts (win rate to scale, fg-sub columns, label and sample size below, a short "Low" tag under 10 games) by game in a session and by local time of day. Under 10 games each panel opens with the yellow notice strip; with no games one "Insights" panel replaces all of them.

## Do's and Don'ts

### Do:
- **Do** build at 390px first and verify every change at 390, 1200x800 and 1440, with no horizontal page scroll.
- **Do** style new surfaces like the reference apps (op.gg, u.gg, Blitz, xdx.gg, deeplol, Porofessor): familiar structure, cleaner finish.
- **Do** pair every win/loss colour with its shape: blue round mark for a win, red diamond for a loss, plus the word.
- **Do** draw every border and rule with the seam utilities (one device pixel).
- **Do** keep figures tabular and set big figures in Barlow Condensed 700.
- **Do** order roles Top, Jungle, Mid, Bottom, Support everywhere.
- **Do** keep the global sticky top navbar on every page except the Home landing page: wordmark, Champions / Builds / Squads, then Live game, the universal search (Ctrl K palette on desktop, full-screen icon on phone), account menu (own profile, favourites, settings). Home carries its own account control instead (top-right on the web, in the title bar in the app), reusing the navbar's menus.
- **Do** keep match history the hero of a profile, with rank and champions in a sticky lg+ sidebar; on phone show rank then history, and give champions their own tab.
- **Do** show the MVP/VALOR/placement chip on every match row and let rows expand in place to detail and insights.
- **Do** state sample size as plain text ("12 games"). No "Low sample" tag.
- **Do** put new colours in the `[data-theme]` block as `--fc-*` variables so region themes can replace them.

### Don't:
- **Don't** add drop shadows, glows or lift effects, or blur anything but the scrolled navbar.
- **Don't** add a constellation, star-map or lit-map motif; that direction was rejected.
- **Don't** make any layout depend on `--fc-band` or `--fc-texture`, and don't paint the motif at full strength over a header (use `SplashBand motif` / `MotifLayer`).
- **Don't** put a splash, photo or other art behind any page but Home, the champion and profile headers and the end-game share card (the approved exceptions). Don't use a splash or gradient in the navbar, palette or results, except a region theme's `--fc-band` gradient on the unscrolled navbar (approved 2026-12-11; scrolled, the navbar is frosted ground as usual).
- **Don't** set search input text under 16px on phone (iOS zooms the page).
- **Don't** show win/loss, blue/red side or better/worse with colour alone.
- **Don't** use a hard-coded `1px` border for a seam.
- **Don't** use proportional numerals in data.
- **Don't** put win levers on the Overview tab; they live in Insights.
- **Don't** hide sample size behind an icon or tooltip only.
