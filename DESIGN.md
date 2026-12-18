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

towerdive looks like the stats sites its players already know (op.gg, u.gg, Blitz, xdx.gg, deeplol, Porofessor): a sticky top bar, a profile header, tabs, a sidebar of rank and champions, and a long match history table that is the hero of the page. The difference is the finish: cleaner, lighter and quieter than the reference apps. One container, one-device-pixel seams, no shadows, no ads, no decoration. Familiarity is the point; a player who has used op.gg finds everything where they expect it.

The palette is Catppuccin Mocha: a crust page ground, base panels with mantle headers, surface0 seams, pastel accents. Mauve carries action, selection and focus; blue and pink-red carry win and loss, always with a shape beside them; yellow carries MVP, peach VALOR. Type is two families: Barlow Condensed in caps for labels, headings and big figures, Barlow for everything you read. Every figure is tabular so columns line up.

The density is a data table's: 14px body, 10px row padding, 16px gutters on a phone. The layout starts at a 390px phone and grows to the 1200x800 desktop app window and a 1440px browser; nothing is designed for desktop first. A lit-map / constellation direction was rejected: no glow, no map motif; the only texture is the theme motif on the profile header and squad hero. Champion art behind content is allowed in exactly three places: Home's splash, the faded header band on the champion page and the profile, and the end-game share card's splash.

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
- **Mocha Mauve** (accent): primary buttons, the active tab and its 2px underline, the wordmark, "Show all" links, text selection, caret, the 2px focus outline. Text on a filled button is **Crust Ink** (accent-ink).

### Secondary
- **Mocha Blue** (win): win marks and labels, the 6% win-row tint, "better than usual" trend icons. Also blue side.
- **Mocha Pink-Red** (loss): loss marks and labels, the 6% loss-row tint, "worse than usual" trend icons, input error text and borders. Also red side.

### Tertiary
- **Mocha Peach** (valor): the best player on the losing team.
- **Mocha Yellow** (warn): the MVP chip, thin-data notice strips (8% tint), the filled favourite star.

### Presence
- **Live Green** (live, `--fc-live`, default `#3fd17a`): presence only: the favourites presence dot (and the one-shot ring when a favourite enters a game) and the desktop League client's in-game dot/pill. Lime `#a8d94a` in themes whose accent or win is already green (Blessed Isles, Camavor, Freljord, Ixtal, Shadow Isles).
- **Tier colours** (`packages/ui/src/lib/tier-colour.ts`, identical in every theme): rank text in the favourites menu: Iron `#a19d94`, Bronze `#c58e5d`, Silver `#b5c2cc`, Gold `#e6c15c`, Platinum `#7fb3a6`, Emerald `#34c6da` (cyan, so green only means presence), Diamond `#8fb1ff`, Master `#c98cf0`, Grandmaster `#f0959b`, Challenger `#f5d98c`; "Unranked" fg-faint.

### Neutral
- **Crust Ground** (ground): the page, the sticky navbar, outline-button fill.
- **Base Raised** (raised): panels, inputs, menus, stat grids, scoreboards.
- **Mantle Raised** (raised-2): panel header rows, expanded match detail, nested lever rows, image wells, row hover.
- **Surface0 Seam** (seam): every rule and border, plus neutral placement chips and skeletons.
- **Surface1 Seam Strong** (seam-strong): hovered input border, scrollbar thumb.
- **Mocha Text** (fg): primary text.
- **Subtext0** (fg-sub): secondary values, empty-state body copy.
- **Overlay2** (fg-faint): meta lines, table headers, placeholders, disabled items. Chosen over darker overlays because it holds 4.5:1 on panels and on the win/loss row tints.

### Named Rules
**The Theme Slot Rule.** Colours live in `--fc-*` variables inside a `[data-theme]` block; components only use the semantic names above. The default is `towerdive` (Tower Dusk: this palette, a dusk navbar band, a faint diagonal-hatch motif, 8px radius). The 16 region themes (SPEC §3.1; ids in `packages/ui/src/themes/registry.ts`) redefine the whole set, including their own win/loss pair, plus `--fc-band` (navbar gradient), `--fc-motif` / `--fc-motif-size`, `--fc-header-ground` (profile header / squad hero backdrop, always `cover`), `--fc-texture` / `--fc-texture-size` (that gradient + the motif at full strength, for anything else) and `--fc-radius` (0 Noxus … 12 The Void). Every theme sets band and texture, but no layout may depend on them. `data-theme` also scopes a theme to any element (picker swatches, squad cards). **The Texture Rule:** the motif is never painted at full strength over a header. It is its own layer at the owner's **texture strength** (0–100 %, default 60 %; layer opacity = strength², `motifOpacity`), drawn inside `SplashBand` under the splash's fades, or without a splash as `MotifLayer` masked to the same fade shape, so it never runs hard into an edge.

**The Theme Guard Rule.** `themes.test.ts` fails the build if any theme block misses a var, if fg, fg-sub, fg-faint, win or loss drops under 4.5:1 on panels or the 6% row tints, if accent-ink on accent drops under 4.5:1, if accent, win and loss sit closer than 30° in hue, if live drops under 4.5:1 or sits within 30° of accent, win or loss, or if a tier colour drops under 4.5:1 on any theme's panels. Per-theme win/loss is allowed because the shapes carry the meaning.

**The One Job Rule.** Each pastel means one thing. Mauve is action and focus, blue is win, pink-red is loss, yellow is MVP or caution. Never use win blue for a link or mauve for a result. One exception: yellow also marks the ultimate (R) tile in the in-game skill overlay.

*Approved exception: champ select companion team sides.* The desktop `/champ-select` page tints **Your team** win blue and **Enemy team** loss pink (header 14%, 3px inset edge 40%), Blitz-style, because side is read at a glance mid-draft. Never colour alone: headers carry ◆ / ● and the words "Your team" / "Enemy team". No other page uses side tints.

**The Shape-First Rule.** Win/loss is never colour alone. A win is a round 8px mark, a loss a 7px square rotated 45° (a diamond), a remake a 2px dash, and the word ("Win", "Loss") is always present, visibly or as screen-reader text.

## Typography

**Display Font:** Barlow Condensed 600/700 (with Barlow, ui-sans-serif)
**Body Font:** Barlow 400/500/600/700 (with ui-sans-serif, system-ui)

**Character:** The condensed caps read like a game client's scoreboard and pack long Riot IDs and big figures into narrow columns; Barlow is the same family at normal width, so body and caps share x-height, figure shapes and stroke, and stays legible at 12px. Both are self-hosted woff2 (SIL OFL), latin and latin-ext. Chosen over Onest, whose wide, quirky figures clashed with the condensed caps.

### Hierarchy
- **Display** (Barlow Condensed 700, 30px phone / 40px md+, line-height 0.95): the profile's Riot ID only (tag in 600 fg-faint). Wraps anywhere so long names never overflow.
- **Headline** (Barlow Condensed 700, 24px, line-height 1.25): rank name, the big lever figure, error-state headings. Mixed case.
- **Title** (Barlow Condensed 600, 13px, uppercase, 0.1em): panel titles, buttons, tabs, navbar sections, result labels (700).
- **Body** (Barlow 400, 14px, line-height 1.45, tabular): all reading text and table values; semibold for KDA and stat values.
- **Body small** (Barlow 400, 12–13px): meta lines under values, panel asides, footer.
- **Label** (Barlow Condensed 600, 11px, uppercase, 0.1em): table column headers, menu group labels, MVP / VALOR chips, "Soon" tag. Never below 11px for text that carries meaning.
- **Wordmark** (Barlow Condensed 700, 52px phone / 72px md+, line-height 0.95, "tower" fg + "dive" mauve, after the tower mark): Home only.
- **Home search text** (Barlow 400, 17px): the Home search box only; the navbar palette uses 14px, the phone full-screen search 16px.

### Named Rules
**The Type Scale Rule.** Sizes come only from the `text-N` tokens in `styles.css` (never `text-[Npx]`): 10, 11, 12, 13, 14, 16, 17, 20, 22, 24, 30, 40, 52, 72. At 1600px wide and up every token steps up about 7% (body 14 → 15px); phones, the 1200x800 window and 1440 are unchanged. Sizes in this document are base values.

**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on the body and never switched off. Every KDA, CS, LP, percentage and duration aligns in its column.

**The Two Voices Rule.** Condensed caps are for naming and counting (labels, titles, big figures); Barlow is for reading. Never set a sentence in condensed caps and never set a panel title in plain Barlow.

## Layout

**Mobile-first is mandatory.** Every UI change must work fully at a 390px phone, the desktop app's 1200x800 window and a 1440px browser, with no horizontal page scroll at any of them. Build the phone layout first and add columns upward.

- **Frame:** content max width 1440px, centred. Gutters 16px phone, 40px from md (768px). Section padding 16px phone, 24px md+.
- **Breakpoints:** Tailwind defaults: sm 640, md 768, lg 1024, xl 1280. lg is the structural switch.
- **Site structure (SPEC §3.0):** a global sticky top navbar (56px, ground fill, bottom seam) on every page except Home (a navbar-free landing built around the universal search): wordmark left, the section links (Champions / Tier list / Runes / Items / Squads / Live game, "Soon" until they exist), the search button centred, the account menu right. Below lg the sections fold into a menu button beside the account menu; the search fills the remaining width.
- **Profile:** header (icon with level, Riot ID, region · summary line, Update and Favourite), then tabs Overview / Ranked / Champions / Insights / Encounters (`?tab=` in the URL). The summary line sits inline after the region (13px fg-sub): key facts (role, streak, champion) in fg 600, the streak in win blue / loss pink with a ▲/▼ shape, an 18px champion icon, the whole line fg-faint under 10 games, each clause kept whole so it breaks only between clauses; "No games stored yet" without games.
  - **lg+:** two columns, sidebar `minmax(300px, 340px)` + main `minmax(0, 1fr)`, gap 20px. Sidebar: Ranked card, Squads panel (when in 1+ squads), Duo partners panel, then the season champion list (top 7, "Show all N" opens the Champions tab); sticky under the navbar only while it fits the viewport, taller it scrolls with the page. Match history fills the main column and is the hero.
  - **Below lg:** one column: rank card, Squads panel, Duo partners panel, then match history; the full champion list is the Champions tab. Win levers live in Insights at every width.
- **Tables shed columns, not width:** match history drops CS below sm and Items below xl; on phone the result word becomes screen-reader text and only the mark shows. The scoreboard hides items below sm, and in match history puts the two teams side by side only when its own container is 68rem+ (container query). Cells use `min-w-0` and truncation so nothing pushes the page wider.
- **Rhythm:** panels stack with 16px gaps (20px at lg+). Panel header rows 44px min; list rows pad 10px vertically, 16px horizontally.

### Named Rules
**The Role Order Rule.** Roles always appear in the order Top, Jungle, Mid, Bottom, Support: filters, scoreboards, role breakdowns, any role list.

**The One Width Rule.** Every page body and tab uses the full frame (max 1440px, same gutters as the profile Overview). No page or tab caps its content narrower. Exceptions are components with their own size: the centred Home search, the 760px share card, dialogs and popovers, error/empty messages. Text measures inside a block (`max-w-[60ch]` on a paragraph) stay left-aligned.

**The Hero History Rule.** Match history is the largest thing on a profile at every width. On a phone nothing sits above it except the header, tabs, the rank card, the Squads panel (if any) and the Duo partners panel.

## Elevation & Depth

Flat. There are no drop shadows anywhere, including menus and popovers. Depth is tonal: crust ground under base panels, mantle for headers and nested content, each edge a one-device-pixel surface0 seam. State shows as a tonal step (hover to raised or raised-2, highlighted menu item to seam), never as lift.

### Named Rules
**The One Device Pixel Rule.** Every seam is exactly one physical pixel. The `--seam` width is 1px at 1x and shrinks to 0.8 / 0.667 / 0.5 / 0.334 CSS px at 1.25 / 1.5 / 2 / 3 dppx. Use the seam utilities for all rules and borders; a hard-coded `1px` border is a bug.

**The No-Lift Rule.** No drop shadow, no glow, no lift. Menus float on a seam border and a raised fill. One approved finish and nothing else: the navbar's frost once the page scrolls (72% ground, 14px backdrop blur). Popovers, the search palette and its scrim stay unblurred.

## Shapes

Gently rounded and consistent. The theme corner (`--fc-radius`, 8px in towerdive) goes on panels, buttons, inputs, menus, the profile icon and nested stat grids; each region theme sets its own (0–12px). Smaller pieces step down: 4px for champion icons and menu items, 3px for chips, tags, item icons and skeletons. Fully round only for account avatars and the rank emblem well. The loss diamond and win circle are the only decorative geometry. Champion art is scaled 110% inside its frame to crop Riot's baked-in border; a failed image becomes a dashed-seam box with the champion's initials so a CDN miss never leaves a hole.

## Components

### Buttons
Compact, caps-labelled, no lift, theme corner, heights 32 / 36 / 40. **Primary** mauve fill with crust ink, one per area (Update on the profile header). **Outline** ground fill + seam border, hover turns border and text mauve. **Ghost** fg-sub, hover raised fill. **Danger** outline in loss colour (Delete, unlink, sign out everywhere); never the only way to see a state. Press scales to 97%, disabled 50%, focus is the global 2px mauve outline at 2px offset.

### Chips and Tags
- **Tier chip:** the tier letter (S+ … D) in condensed 700 on mauve mixed at 100 → 8%; crust ink on S+ and S, fg otherwise. The letter is always there, so tier never rests on colour.
- **Win-rate bar:** the figure, then a 44×6 aria-hidden bar (seam track, win-blue fill) growing from 0 over 600ms (`grow-in`, shared by every share bar).
- **MVP / VALOR chips:** yellow for the best winner, peach for the best loser, 15% tint, condensed caps 11px; other placements fg-sub on seam. After the KDA ratio in every match row and beside every scoreboard player.
- **Low sample (no tag):** there is no "Low sample" tag. A stat under 10 games (100 for global tables) shows its plain game count and, where a list dims rows, its figures dim; when every row of a list is under 10, nothing dims.
- **Soon tag:** fg-sub on seam, 11px, for sections and settings that don't exist yet.
- **Route loading bar (web):** a 2px mauve sliver across the top while a page or its filters load, fading in after 150ms. The page being left keeps its content; only a page reloading its own data shows skeleton rows.
- **Skeletons mirror what loads:** built from the loaded component's own grid, headers and panel titles, bars only where data goes (static labels and filters render for real, filters inert); same row count and height as a typical result and its own phone layout, so nothing jumps when data lands.

### Cards / Containers (Panel)
The one container: raised fill, seam border, theme corner, 16px padding. Static on hover: a Panel is never clickable. A 44px mantle header row with a seam beneath holds the title (condensed caps 13px) left and an optional faint aside ("This season", "120 games") right. Every list, card and empty state on a profile lives in a Panel.

### Inputs / Fields
- **Universal search (combobox):** players, champions, items, runes and shards in one box. Raised fill, seam border, focus mauve border (no ring). Home 56px / 17px text; navbar palette 36px / 14px; phone full-screen 40px / 16px so iOS doesn't zoom. Invalid Riot ID: loss border plus a message saying what is missing ("Add the tag, like Name#EUW").
- **Region chip:** a native select dressed as a chip inside the box; appears only once the text has `#` or a Players group is listed.
- **Dropdown:** one flat list in rank order (not grouped) with a faint type tag at each row's right, first row highlighted, rows 44px min. Before typing: a **You card** (when "This is me" is set) then up to 5 **Recent** rows with a × (44px on phone); with neither, no dropdown on focus. **No match:** "Nothing in the brush." over a faint sentence naming the search.

### Motion
One easing for every arrival: `ease-out-expo` (cubic-bezier(0.16, 1, 0.3, 1)). Everything is off under reduced motion.
- **Page entrance:** page headers and every Panel (`data-enter`) rise 8px and fade in over 420ms, siblings staggered 45ms (cap 6) where `sibling-index()` is supported. Plays from the server HTML, no script.
- **Hero figures:** champion header and item/rune/shard stat strip count up over 800ms when a page opens in-app; the first server-rendered page shows final figures (no flash of zero).
- **Indicators:** tab underline and segmented fill slide (300ms). Expands keep 200ms open / 180ms close.

### Header art
Champion page (behind header and role cards) and profile header (the owner's chosen champion + skin, else the most-played champion's default splash): splash at 55% opacity under two ground gradients (left to right, solid at both ends so the right edge never cuts off; and rising from the bottom). Fades in over 700ms; a failed image leaves plain ground. Decorative. Item, rune, shard, tier list and vs pages have none.

### Home (landing)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#home-landing).

### Navigation
- **Top navbar:** sticky, 56px, ground fill, bottom seam; frosted once scrolled (No-Lift Rule). Brand: the tower mark (mauve turret diving down; same geometry as `favicon.svg`) then the wordmark; below sm only the mark (name stays as screen-reader text). Section links in condensed caps 13px fg-faint with "Soon" tags, never wrapping. The search button shrinks first in the 1200px desktop window. Unscrolled, a region theme paints `--fc-band` behind the bar. Signed out, a gear button (`aria-label` "Settings") sits before Sign in; signed in, Settings is an account-menu item.
- **Account trigger** (`TriggerAvatar`, `packages/ui/src/account/rank-badge.tsx`): the one ring + client dot used by navbar, Home corner and desktop title bar: primary linked profile icon (else provider avatar, else initial) in an accent ring, the desktop League client dot bottom-right, display name from xl. No rank badge.
- **Account menu** (360px, scrolls inside): **League header** (one row opening your profile with a **phase pill**: champ select accent, in game green, error loss; with no client account, a caption + pill + what to do + Try again), **Last game**, **Favourites** (caps label "FAVOURITES · 4 ONLINE", count only when someone is online, + "View all"), then compact cards: desktop Check (becomes an accent Update card when available), Settings, Sign out; web Settings, Sign out, Admin when applicable, My profile instead of the League header. Favourite rows (up to 5, 44px below md): icon with a small accent tower mark for towerdive users and a presence dot (hollow live ring = app open, League closed; solid = League open), name + faint #tag (truncates, never the status), rank in its tier colour, status right, a ⋮⋮ grip (drag, or Alt+↑/↓). Online rows sort first; re-sorted rows glide 200ms and an avatar rings once when its player enters a game (off under reduced motion).
- **Desktop frameless window & title bar:** frameless (native shadow/resize kept) with a one-device-pixel accent hair-ring (stronger focused, hidden maximised). On inner pages the title bar merges into the navbar (`--fc-band`, empty space draggable, double-click maximises): `←` `→` history buttons after the wordmark, window controls far right (✕ hides to the tray). On Home the splash bleeds to the top pixel under a 38px transparent scrim carrying mark + wordmark, arrows, account control and window controls (`RootErrorScreen` uses it without arrows). Web renders none of it.
- **Desktop address bar:** a read-only 28px strip inside the sticky header, between the navbar row and the in-game / champ select banners (`AddressBar` in `window-chrome.tsx`). Hairline style: ground fill until the page scrolls (then transparent so the header's frost covers both), a seam above, no field box. `←` `→` Reload Home left; the URL on one line (host and query fg-faint, path fg), `cursor: copy` and an inset accent ring on hover (no glow), click copies; Copy link and Open in browser right. A copy turns the icon into an **accent** ✓ and the "Link copied" toast leads with an accent check: mauve, not Live Green, which stays reserved for presence. App-only pages show a lock + "towerdive app · <page>" with Copy / Open disabled. With the bar on, the navbar drops its arrows; on Home the overlay turns solid ground. The header publishes its live height as `--nav-h` (default `3.5rem`); sticky filter bars and sidebars sit at `top-(--nav-h)`.
- **Search:** desktop shows a "Search…" button with a "Ctrl K" hint opening a 600px palette over a 72% crust scrim (no blur, no shadow); Escape or scrim click closes. Phone: a 44px icon button opens the full-screen search.
- **Tabs:** condensed caps 13px, 48px high, fg-faint; active is mauve with a 2px mauve underline on the bar's seam, sliding to the new tab. Profile tabs: Overview, Ranked, Champions, Insights, Encounters. **Below sm** the bar is 5 equal columns, 56px high, a 16px icon over a short 11px label (Champs, Players). A tab may carry a **count chip** ("Encounters 15"), hidden below sm.

### Settings and theme picker
- **Page (`/settings`):** a 200px section nav (Appearance, Account, Desktop app) beside the panels at lg or a tab row above below lg. Each section is a Panel; sections are an array (`SettingsSection`) so others append theirs.
- **Theme picker:** a radio group of swatch cards in groups (Default · Champion regions · Lore regions), each a mini app drawn in that theme; selected = accent border + inset ring + ✓ badge. Hover or keyboard focus previews the theme on the whole app; click/arrow keys save; leaving the group restores the saved one.
- **Switch rows:** label, fg-sub description (60ch), optional faint hint, the switch right, `aria-describedby` on description + hint. A "Soon" row is dimmed, disabled, tagged. A row may carry a **note chip** for a requirement (outline, mixed case, e.g. "Borderless / Windowed") and a **preview** thumbnail.

### Accounts (dialogs, toasts, favourites)
- **Dialog (`AppDialog`):** 90px from the top, centred, 420px (460 for lists), raised, seam border, theme corner, over a 72% crust scrim; title condensed 700 24px; ✕ top-right (44px below md). No shadow.
- **Sign in:** two provider tiles with the real Discord and Google marks. Signed out, the profile star opens it titled "Sign in to save Name#TAG" and applies the favourite after sign-in. The favourites cap (20) dialog lists all with ghost Swap.
- **Toasts:** bottom-right stack (360px max), raised, seam border; leading avatar or spinner, title, faint meta, ghost actions (Undo, Open again, Cancel) or a ✕; 6s auto-close paused on hover/focus, except persistent ones (desktop "Finish signing in in your browser"). One polite `role="status"` region; errors get a loss-tinted border.
- **Favourite button:** outline, ☆ "Favourite" → warn ★ "Favourited", `aria-pressed`.
- **Settings → Account:** identity + Sign out; **Sign-in methods** (Disconnect disabled on the last one with a faint explanation) beside **League accounts** (native radio list = "me", Look / List as alt / Status switches + ghost Unlink) from lg; Favourites in your manual order (⋮⋮ grip: drag or Alt+↑/↓; footer "n of 20"). **Danger zone** is last while signed in: loss-tinted Panel, outline loss "Delete account" (type DELETE to enable).
- **You promo (tier list, matchups):** a Panel "Your record, next to every champion" with one primary lg button: Sign in / Get the towerdive app ↗ / Open League (desktop).

### Profile look (customisation, approved mock 2026-12-13)
- **Member badge** after the #TAG in the profile h1: tower mark + "towerdive" in condensed caps 11px, accent on a 14% tint; only when the owner's Look is on. **Favourite row:** up to three 32px champion icons in a plain row (no overlap, rotation or border), names joined ", ", each icon linking to its champion page. **Bio:** 14px fg-sub, max 60ch. **Alts:** an outline "N other accounts ▾" menu in the action row, hidden when none.
- **Theme chip (visitors):** "<swatch> <Theme> theme" top-right of the header, info only (on phone the header gains top padding so it sits above the name). **Edit look chip (owner):** pencil + "Edit look" bottom-right (44px hit area on phone), a static accent dot until the first save.
- **Customise drawer:** 400px on the right under the navbar (raised-2, left seam, no scrim, no shadow); phone: a 72dvh bottom sheet with 12px top corners. Fields: Background (default most played, "From your games", search, skin strip), Profile theme (re-click unsets), **Texture** right under it (live "60%", a tile of the theme's header ground + motif beside an accent slider, 5 % steps), Favourite champions (up to 3), Bio (n/100, plain text), Show on your League accounts. Sticky footer: hint, ghost Cancel, primary Save. Changes preview live in the header behind it.
- **Merge dialog:** AppDialog at 560px, two seam cards (This account ← other; arrow in accent, ↑ on phone), ghost Cancel + primary Merge accounts.

### Segmented control and filter selects
- **Segmented:** Radix ToggleGroup in a seam-bordered box (scrolls horizontally when crowded); condensed caps 12px, 28px high; on = seam fill + fg, the fill sliding between options. Used for role filters, the Encounters filter and the Match History queue filter. Roles in Role Order with "All" first.
- **Filter select:** native select dressed as a chip: raised fill, seam, 32px, faint label then value, ▾; focus border mauve.

### Champions grid
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#champions-grid).

### Tier list (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#tier-list-signature).

### Matchups panel and vs page (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#matchups-panel-and-vs-page-signature).

### Match row (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#match-row-signature).

### Ranked tab (signature, approved mock 2026-12-16)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#ranked-tab-signature-approved-mock-2026-12-16).

### Champions tab (signature, approved mock 2026-12-14)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#champions-tab-signature-approved-mock-2026-12-14).

### Win lever row (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#win-lever-row-signature).

### Encounters tab (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#encounters-tab-signature).

### Duo partners panel (approved mock 2026-12-15)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#duo-partners-panel-approved-mock-2026-12-15).

### Squads (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#squads-signature).

### Item, rune and shard pages (signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#item-rune-and-shard-pages-signature).

### In-game skill overlay (desktop, approved mock 2026-12-14)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#in-game-skill-overlay-desktop-approved-mock-2026-12-14).

### End-game summary (desktop, signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#end-game-summary-desktop-signature).

### Champ select companion (desktop, signature)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#champ-select-companion-desktop-signature).

### Error screen
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#error-screen).

### Admin panel (web and desktop)
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#admin-panel-web-and-desktop).

#### Crawler
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#crawler).

### Role icons
Use the shared `RoleIcon` from `packages/ui/src/components/role-icon.tsx` beside a visible role label when lane recognition helps. The five [League position glyphs](https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/svg/) inherit the label colour. Place the 16px icon 4px before the text. The icon is decorative. Omit both when the match role is unknown.

### Icon links
Item and rune icons that open their page (champion page build and rune panels, match rows, scoreboard): pointer cursor, a 2px mauve outline at 2px offset on hover and focus, and a small name tip above. The name is the accessible label. On phone the hit area is 44px tall and the icon's width plus 2px a side, so packed icons (match-row items) don't overlap. Dense match rows keep these out of the tab order.

### Insight sections
Screen rules: [docs/DESIGN_SCREENS.md](docs/DESIGN_SCREENS.md#insight-sections).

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
- **Don't** put a splash, photo or other art behind any page but Home, the champion and profile headers and the end-game share card (the approved exceptions). Don't use a splash or gradient in the navbar, palette or results, except a region theme's `--fc-band` gradient on the unscrolled navbar (scrolled, the navbar is frosted ground as usual).
- **Don't** set search input text under 16px on phone (iOS zooms the page).
- **Don't** show win/loss, blue/red side or better/worse with colour alone.
- **Don't** use a hard-coded `1px` border for a seam.
- **Don't** use proportional numerals in data.
- **Don't** put win levers on the Overview tab; they live in Insights.
- **Don't** hide sample size behind an icon or tooltip only.
