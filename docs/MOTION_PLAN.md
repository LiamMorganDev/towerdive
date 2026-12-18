# Motion polish plan

> Not built yet; tracked in [SPEC §8 Future plans](SPEC.md#8-open-items). Written 2026-12-14 from a review of 14 animation/graphics repos
> (motion, anime.js, Lottie, Remotion, Motion Canvas, Manim, Konva, two.js, gifenc, shifty, lume, TweenJS, ola, affectui).

## Where it stands

towerdive already has its own motion system. **Don't add an animation library** (motion, anime.js, GSAP, TweenJS,
shifty): they would duplicate it, and stack changes need the user's OK.

Already built (reuse, don't rebuild):

| What | Where |
| --- | --- |
| One easing `--ease-out-expo`, `fc-*` keyframes, `.fc-stagger` | `packages/ui/src/styles.css` (~575, ~789) |
| Global reduced-motion kill switch (CSS anims/transitions → 0s) | `packages/ui/src/styles.css:846` |
| Sliding tab underline / segmented fill | `packages/ui/src/components/indicator.tsx` (`useIndicator`) |
| Number count-up (from 0) | `packages/ui/src/components/count-up.tsx` (`CountUp`, `markHydrated`) |
| FLIP row slide on re-sort (WAAPI, 180ms) | `packages/ui/src/profile/champions-tab.tsx:110` (`useFlip`, local) |
| Share card reveal + PNG export (html-to-image, lazy) | `packages/ui/src/game-summary/share-card.tsx`, `share-actions.tsx` |
| Motion rules | `DESIGN.md` § Motion (~296) + per-component lines |

Spec: `DESIGN.md` (motion rules), `PRODUCT.md`. Recharts animation is **off on purpose** (`isAnimationActive={false}`); leave it.

The gaps this plan fills: (1) menus/popovers close instantly, (2) only one table animates re-sorts, (3) `CountUp`
restarts from 0 when a value changes, (4) route changes are hard cuts, (5) the share card can only be saved as a
still image.

## Rules for every slice

1. Work in a fresh worktree off `main`, one branch per slice (`feat/motion-<slice>`).
2. Global CLAUDE.md UI rules apply: invoke `ui-ux-pro-max` + `impeccable` and use `ui-build`, so there's an
   **Artifact mock with options → user approval before code** (slices 4 and 5 need this; 1–3 are small enough to
   show as a before/after recording in the mock step, still get approval). Then `ui-handback` (before/after
   screenshots, desktop + mobile, light).
3. Reduced motion: CSS animations are covered by the global rule. **JS/WAAPI animations are not**, so every
   `el.animate()` / rAF loop must check `matchMedia('(prefers-reduced-motion: reduce)')` (both current ones do).
4. Only animate `transform` / `opacity`. Use `--ease-out-expo` for arrivals. Exits are shorter than entrances.
5. Update `DESIGN.md` for each behaviour change in the same commit.
6. Gate: `pnpm check` green. Desktop: smoke test `pnpm --filter desktop tauri dev`.

## Slices (in order; each one ships on its own)

### 1. Exit animations for menus, popovers, dialogs (CSS only)

- Add `@keyframes fc-fade-out` (opacity 1→0, optional 2px rise) next to `fc-fade-in` in `styles.css`.
- Wherever `data-[state=open]:animate-[fc-fade-in…]` is used, add `data-[state=closed]:animate-[fc-fade-out_100ms_ease-in]`.
  Sites (grep `data-\[state=open\]:animate`): `admin/system.tsx`, `champion/champion-page.tsx`,
  `client/lcu-status.tsx`, `game-summary/share-actions.tsx`, `profile/insights.tsx`, `profile/insights-more.tsx`,
  `profile/look.tsx`, `profile/nav.tsx` (×2), `profile/win-levers.tsx`, `settings/hover-editor.tsx`,
  plus `components/dialog.tsx` (overlay + content) and `profile/customise-drawer.tsx`.
  Radix `Presence` waits for `animationend` before unmounting, so that's all it takes.
- Toasts (`components/toast.tsx:75`): check how they're dismissed; add an exit only if they unmount through Presence
  or an exit state. Otherwise note it and skip.
- Done: every menu/popover/dialog fades out in about 100ms and closes instantly under reduced motion. DESIGN.md
  "Menus: … 150ms fade in" now also says "100ms fade out".

### 2. Shared FLIP for every sortable table

- Move `useFlip` out of `champions-tab.tsx` to `packages/ui/src/components/flip.ts` and export it like the other
  components. Keep its reduced-motion check.
- Apply it (rows get `data-flip={stableId}`, container gets the ref, pass the sort key + filter as `order`) to:
  `stats/stat-table.tsx`, `tiers/tier-list-page.tsx`, `profile/encounters.tsx`, `admin/users.tsx`.
- Watch out for virtualised or paged lists: only animate rows that stay mounted. Also skip it on tables that are
  more than ~200 rows long (say so in a `shortcut:` comment if you cap it).
- Done: re-sorting or filtering slides rows in all five tables. DESIGN.md and docs/DESIGN_SCREENS.md mention FLIP on each table it applies to.

### 3. `CountUp` tweens from the previous value (idea from ola/shifty)

- Today a changed `value` restarts from 0. Keep a `useRef` of the last shown number. If the new value has the same
  prefix/suffix/decimals, tween from previous → next. A first mount still counts up from 0 (current behaviour).
- Move the parse/format into a pure function and add a small Vitest test (`count-up.test.ts`): parse
  `"86.7k"`, `"53.0%"`, `"1,234"`, and interpolate between two values.
- Then consider it for live-changing figures: profile rank card LP and season win rate after a profile refresh, and
  the Debrief LP change, if the Debrief shows LP (check `game-summary/debrief.tsx`; it currently has no LP figure,
  so ask the user before adding one).
- Done: admin Overview figures tween old → new on refresh with no flash of zero, and the test passes.

### 4. Route cross-fade with View Transitions (mock first)

- TanStack Router: `defaultViewTransition: true` in `createRouter` at `apps/web/src/router.tsx:27` and
  `apps/desktop/src/routes.tsx:887`.
- CSS in `styles.css`: `::view-transition-old(root)` / `::view-transition-new(root)` around 150–200ms,
  `--ease-out-expo`. Give the sticky navbar its own `view-transition-name` so it doesn't fade. Turn it off under
  reduced motion (`@media (prefers-reduced-motion: reduce) { ::view-transition-group(*) { animation: none } }`).
- Check that it plays well with the route loading bar (`fc-route-bar`), skeletons and scroll restoration.
  Browsers without support just cut instantly, which is fine.
- Mock options: none (today) / cross-fade / fade + 4px rise / shared-element morph for champion icon → champion page.
- Done: the approved option works on web + desktop, and DESIGN.md § Motion describes it.

### 5. Animated GIF share card (new dependency: ask the user first)

- Needs the user's OK to add `gifenc` (~10 KB, no deps). Lazy-load it like html-to-image is in `share-actions.tsx:24`.
- Recipe: render the card with `reveal`, pause its animations (`node.getAnimations({ subtree: true })`), step
  `currentTime` across about 1.2s in about 20 frames, `toCanvas` each frame at half size (540×450), then
  `quantize` + `applyPalette` + `GIFEncoder` → Blob → the same save/copy flow as the PNG.
- Add it as a "Save GIF" item in the existing share menu. Keep PNG as the default.
- Mock first: where the item goes, frame size, loop or play once, file-size target (< 2 MB).
- Riot policy (SPEC §5): the user's own match data plus the existing `DISCLAIMER` on the card, so it's fine. Check
  that the disclaimer shows on every frame.
- Done: the GIF plays the splash wipe → stamp → band, weighs under 2 MB, and the reduced-motion user still gets a
  PNG by default.

## Out of scope (decided not worth it now)

- motion / anime.js / GSAP / TweenJS / shifty: the house system already covers them.
- Lottie: rank art is Riot's and the app has no custom animations to play.
- Remotion / Motion Canvas / Manim: only for a future "season recap" video. Propose it as a SPEC item, not part of this.
- Konva / two.js: only if a map heatmap feature (deaths/wards) is ever specced. Storage rule: derived rows only.
- lume (3D), affectui (agent UI): not relevant.

## Open questions for the user (ask with AskUserQuestion at the start of the slice they belong to)

1. Slice 3: should the Debrief gain an LP change figure that counts up?
2. Slice 4: which route-transition option?
3. Slice 5: OK to add `gifenc`? GIF should loop or play once?

## Risks / not verified

- Toast dismissal path not read, so slice 1 may skip toasts.
- View Transitions + TanStack Start SSR hydration not tested. If the first navigation flickers, enable it only after `markHydrated`.
- GIF frame capture with html-to-image is slow (~20 renders). Show a spinner and keep it off the main menu path.
- `encounters.tsx` / `admin/users.tsx` sort code wasn't read in detail, so check that the row ids are stable.
