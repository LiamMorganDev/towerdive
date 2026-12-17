import type { MergedBuild, Role } from '@towerdive/shared'
import { ArrowRight, Check, LoaderCircle, RefreshCw, X } from 'lucide-react'
import { createContext, type ReactNode, use, useEffect, useId, useRef, useState } from 'react'
import type { ChampionStatic } from '../champion/champion-page.tsx'
import { Button } from '../components/button.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { useDesktopNav } from './lcu-status.tsx'

export const IMPORT_PARTS = ['runes', 'itemSet', 'spells'] as const
export type ImportPart = (typeof IMPORT_PARTS)[number]

/** One part of an import as the toast shows it. `text`: the done line (ok) or the reason (bad). */
export type PartState = { state: 'wait' | 'busy' | 'ok' | 'bad'; text?: string }

export type ImportRun = {
  /** Changes on every new import (restarts the toast's 8 s timer). */
  id: number
  champion: { id: string; name: string }
  role: Role
  variantName?: string
  kind: 'manual' | 'auto'
  /** Auto-import had no assigned role and used the champion's most-played one (D9). */
  mostPlayed: boolean
  /** Auto-import found no build for the locked champion: nothing was changed. */
  noBuild: boolean
  parts: Record<ImportPart, PartState>
}

export type BannerVariant = { id: string; name: string; wr: number }

/** Your champ-select champion (locked, else hovered), with the builds auto-import / the banner would use. */
export type ChampPick = {
  key: number
  id: string
  name: string
  locked: boolean
  /** Null = no towerdive build for it (the banner hides). */
  role: Role | null
  /** Top 3 standard builds for `role`, shown as one-click pills in the banner. */
  variants: BannerVariant[]
  /** Variant currently imported in this champ-select lock-in, if any. */
  importedVariantId: string | null
}

/** What the desktop shell gives the import UI (Runes status row, champ-select banner, toast). Null on the web. */
export type DesktopImport = {
  pick: ChampPick | null
  /** Data Dragon id of the champion build page on screen (lowercased), else null. */
  viewing: string | null
  run: ImportRun | null
  /** Switch & auto-import a build variant on the locked champion (no-op unless auto-import is enabled & champ is locked). */
  importVariant: (build: MergedBuild, data: ChampionStatic, variantId: string) => void
  /** The champ select companion page is on screen (the banner hides there). */
  onChampSelect: boolean
  openChampSelect: () => void
  /** Banner pill click: instant-imports when auto-import is enabled, else opens that build on the Champions page. */
  selectBannerVariant: (variantId: string) => void
  retry: (part: ImportPart) => void
  dismiss: () => void
  openBuild: (id: string, role?: Role | null, variantId?: string | null) => void
  /** Opens Settings → Automations (the echo line's "Change"). */
  openSettings: () => void
  /** The banner is on screen (pages without the navbar, like home, have none): the toast then skips Open build. */
  bannerShown: boolean
  setBannerShown: (shown: boolean) => void
}

export const DesktopImportContext = createContext<DesktopImport | null>(null)

const busy = (run: ImportRun | null) => !!run && IMPORT_PARTS.some((p) => run.parts[p].state === 'busy')

const link = 'cursor-pointer text-accent underline underline-offset-[.2em] transition-colors duration-150 hover:text-fg'
const xs = 'h-7 px-2.5 text-12'

const onPage = (ctx: DesktopImport, id: string) => ctx.viewing === id.toLowerCase()

/** The champ select banner only shows while you're off the locked champion's build page (and it has a build). */
function bannerUp(ctx: DesktopImport, inChampSelect: boolean) {
  const p = ctx.pick
  return inChampSelect && !!p?.locked && !!p.role && !onPage(ctx, p.id) && !ctx.onChampSelect
}

/**
 * Runes panel auto-import status row (no manual Import button — imports only happen when auto-import is enabled).
 */
export function useRunesImport(
  b: MergedBuild | undefined,
  data: ChampionStatic,
): {
  row: ReactNode
  /** What auto-import will do next (the row's left line), for a compact status chip's tooltip. */
  help: ReactNode
  autoImport: boolean
  openSettings: () => void
  canAutoSwitch: boolean
  importVariant: (variantId: string) => void
} | null {
  const ctx = use(DesktopImportContext)
  const desktop = useDesktopNav()
  const helpId = useId()
  if (!ctx || !desktop || !b) return null
  const { view, nav } = desktop
  const c = data.champion
  const p = ctx.pick
  const canAutoSwitch = nav.autoImport && view.kind === 'champ' && !!p?.locked && p.key === c.key
  let help: ReactNode
  if (!nav.autoImport) help = 'Turn on auto-import in Settings to sync runes, item sets & spells'
  else if (view.kind === 'off' || view.kind === 'offline') help = 'Open League to auto-import'
  else if (view.kind === 'error') help = 'Auto-import needs the League client'
  else if (view.kind === 'connecting') help = 'Connecting to League…'
  else if (view.kind === 'connected') help = 'Auto-imports runes, top 3 item sets & spells on lock-in'
  else if (p && p.key !== c.key) {
    const verb = p.locked ? 'locked' : 'picked'
    help = p.role ? (
      <>
        You {verb} {p.name} ·{' '}
        <button type="button" className={link} onClick={() => ctx.openBuild(p.id, p.role)}>
          Open {p.name}'s build
        </button>
      </>
    ) : (
      `You ${verb} ${p.name}`
    )
  } else if (p?.locked) {
    help = `Picking a build updates runes & spells for ${c.name} ${roleLabel[b.role]}`
  } else {
    help = `Lock in ${c.name} to auto-import runes, top 3 item sets & spells`
  }
  const row = (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-raised-2 px-4 py-[7px] text-12 text-fg-faint seam-b">
      <span id={helpId}>{help}</span>
      <span>
        Auto-import:{' '}
        <b className={cn('font-semibold', nav.autoImport ? 'text-accent' : 'text-fg-sub')}>
          {nav.autoImport ? 'On' : 'Off'}
        </b>{' '}
        ·{' '}
        <button type="button" className={link} onClick={ctx.openSettings}>
          Change
        </button>
      </span>
    </div>
  )
  return {
    row,
    help,
    autoImport: nav.autoImport,
    openSettings: ctx.openSettings,
    canAutoSwitch,
    importVariant: (variantId: string) => {
      if (canAutoSwitch) ctx.importVariant(b, data, variantId)
    },
  }
}

/** Under the navbar in champ select: locked champion + one-click top-3 build pills (instant import when auto-import is On) + Open build. */
export function ChampSelectBanner() {
  const ctx = use(DesktopImportContext)
  const desktop = useDesktopNav()
  const up = !!ctx && !!desktop && bannerUp(ctx, desktop.view.kind === 'champ')
  const report = ctx?.setBannerShown
  useEffect(() => {
    if (!up || !report) return
    report(true)
    return () => report(false)
  }, [up, report])
  if (!ctx || !desktop || !up) return null
  const p = ctx.pick as ChampPick & { role: Role }
  const autoOn = desktop.nav.autoImport
  const isBusy = busy(ctx.run)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-[color-mix(in_oklab,var(--color-accent)_10%,var(--color-ground))] px-4 py-2 text-13 seam-t animate-[fc-drop-in_200ms_ease-out] md:px-10">
      <ChampionIcon championId={p.id} name={p.name} size={24} />
      <span className="min-w-0 truncate">
        <b className="font-semibold">{p.name} locked</b> <span className="text-fg-sub">· {roleLabel[p.role]}</span>
      </span>
      {p.variants.length > 0 && (
        <fieldset aria-label="Top builds" className="m-0 flex flex-wrap items-center gap-1.5 border-0 p-0">
          {p.variants.map((v) => {
            const active = autoOn && p.importedVariantId === v.id
            return (
              <button
                key={v.id}
                type="button"
                disabled={autoOn && isBusy}
                onClick={() => ctx.selectBannerVariant(v.id)}
                title={autoOn ? `Switch & import ${v.name}` : `View ${v.name} build`}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] px-2 py-0.5 text-12 font-semibold seam transition-colors duration-150 disabled:cursor-default disabled:opacity-50',
                  active
                    ? 'border-accent bg-[color-mix(in_oklab,var(--color-accent)_18%,var(--color-raised))] text-fg'
                    : 'bg-raised text-fg-sub hover:border-seam-strong hover:text-fg',
                )}
              >
                {active && <Check className="size-3 text-accent" aria-hidden="true" />}
                <span>{v.name}</span>
                <span className={cn('tabular-nums text-11', v.wr >= 50 ? 'text-win' : 'text-loss')}>
                  {Math.round(v.wr)}%
                </span>
              </button>
            )
          })}
        </fieldset>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {!desktop.nav.autoOpenChampSelect && (
          <Button variant="ghost" className={xs} onClick={ctx.openChampSelect}>
            Open champ select
          </Button>
        )}
        <Button variant="ghost" className={xs} onClick={() => ctx.openBuild(p.id, p.role, p.importedVariantId)}>
          Open build
          <ArrowRight aria-hidden="true" />
        </Button>
      </span>
    </div>
  )
}

const PART_LABEL: Record<ImportPart, string> = { runes: 'Rune page', itemSet: 'Item set', spells: 'Summoner spells' }
const RETRY_LABEL: Record<ImportPart, string> = { runes: 'rune page', itemSet: 'item set', spells: 'spells' }
const AUTO_CLOSE_MS = 8000

const Diamond = ({ className }: { className?: string }) => (
  <span aria-hidden="true" className={cn('size-2 shrink-0 rotate-45 bg-loss', className)} />
)

/** The one place import progress and results show: live parts, Retry per failed part, 8 s bar on success. */
/** Lives in the shared bottom-right `ToastStack` (desktop passes it as the stack's first child). */
export function ImportToast() {
  const ctx = use(DesktopImportContext)
  const run = ctx?.run ?? null
  const failed = run ? IMPORT_PARTS.filter((p) => run.parts[p].state === 'bad') : []
  const isBusy = busy(run)
  const okDone = !!run && !run.noBuild && !isBusy && failed.length === 0
  const [paused, setPaused] = useState(false)
  const left = useRef(AUTO_CLOSE_MS)
  const dismiss = ctx?.dismiss
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new run (id) restarts the 8 s
  useEffect(() => {
    left.current = AUTO_CLOSE_MS
  }, [run?.id])
  useEffect(() => {
    if (!okDone || paused || !dismiss) return
    const start = Date.now()
    const t = setTimeout(dismiss, left.current)
    return () => {
      clearTimeout(t)
      left.current -= Date.now() - start
    }
  }, [okDone, paused, dismiss])

  let body: ReactNode = null
  if (ctx && run) {
    const auto = run.kind === 'auto'
    const build = `${run.champion.name} ${roleLabel[run.role]}${run.variantName ? ` · ${run.variantName}` : ''}`
    const x = (
      <button
        type="button"
        aria-label="Dismiss"
        onClick={ctx.dismiss}
        className="ml-auto grid size-7 shrink-0 cursor-pointer place-items-center rounded-[4px] text-fg-faint hover:bg-raised-2 hover:text-fg"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    )
    if (run.noBuild) {
      body = (
        <div className="rounded-fc border border-[color-mix(in_oklab,var(--color-loss)_55%,var(--color-seam))] bg-raised animate-[fc-rise_200ms_var(--ease-out-expo)]">
          <div className="flex items-center gap-2.5 pt-2.5 pr-2 pb-1.5 pl-3">
            <Diamond />
            <b className="text-14 font-semibold">No towerdive build for {run.champion.name}</b>
            {x}
          </div>
          <p className="px-3 pb-2.5 text-12 text-fg-sub">
            Auto-import skipped. Your rune page, item set and spells weren't changed.
          </p>
        </div>
      )
    } else {
      const fail = failed.length > 0
      const title = isBusy
        ? `${auto ? 'Auto-importing' : 'Importing'} ${build} build`
        : fail
          ? `${auto ? 'Auto-import' : 'Import'} partly failed`
          : `${auto ? 'Auto-imported' : 'Imported'} ${build} build`
      const showOpen = !isBusy && !onPage(ctx, run.champion.id) && !ctx.bannerShown
      body = (
        <div
          className={cn(
            'relative rounded-fc bg-raised seam animate-[fc-rise_200ms_var(--ease-out-expo)]',
            fail && 'border-[color-mix(in_oklab,var(--color-loss)_55%,var(--color-seam))]',
          )}
        >
          <div className="flex items-center gap-2.5 pt-2.5 pr-2 pb-1.5 pl-3">
            {isBusy ? (
              <LoaderCircle className="size-4 shrink-0 animate-spin text-fg-sub" aria-hidden="true" />
            ) : fail ? (
              <Diamond />
            ) : (
              <Check className="size-4 shrink-0 text-fg-sub" aria-hidden="true" />
            )}
            <b className="text-14 font-semibold">{title}</b>
            {x}
          </div>
          <div className="px-3 pb-2.5">
            {auto && run.mostPlayed && (
              <p className="mb-2 text-12 text-fg-sub">
                No assigned role, so we used {run.champion.name}'s most-played: {roleLabel[run.role]}.
              </p>
            )}
            <ul className="flex flex-col gap-[5px] text-13">
              {IMPORT_PARTS.map((k) => {
                const s = run.parts[k]
                return (
                  <li key={k} className="flex items-start gap-2">
                    {s.state === 'ok' && (
                      <>
                        <Check className="mt-0.5 size-3.5 shrink-0 text-fg-sub" aria-hidden="true" />
                        <span>{s.text}</span>
                      </>
                    )}
                    {s.state === 'busy' && (
                      <>
                        <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        <span>{PART_LABEL[k]}…</span>
                      </>
                    )}
                    {s.state === 'wait' && (
                      <>
                        <span
                          aria-hidden="true"
                          className="mx-0.5 mt-[3px] size-2.5 shrink-0 rounded-full border-[1.5px] border-seam-strong"
                        />
                        <span className="text-fg-faint">{PART_LABEL[k]}</span>
                      </>
                    )}
                    {s.state === 'bad' && (
                      <>
                        <Diamond className="mx-[3px] mt-[5px]" />
                        <span className="text-loss">
                          <span className="sr-only">Failed: </span>
                          {s.text}
                        </span>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
          {!isBusy && (fail || showOpen) && (
            <div className="flex items-center gap-2 px-3 pb-3">
              {failed.map((k) => (
                <Button key={k} className={xs} onClick={() => ctx.retry(k)}>
                  <RefreshCw aria-hidden="true" />
                  Retry {RETRY_LABEL[k]}
                </Button>
              ))}
              {showOpen && (
                <Button variant="outline" className={xs} onClick={() => ctx.openBuild(run.champion.id, run.role)}>
                  Open build
                </Button>
              )}
            </div>
          )}
          {okDone && (
            <div className="h-0.5 overflow-hidden rounded-b-fc bg-seam">
              <i
                key={run.id}
                className="block h-full origin-left bg-fg-sub animate-[fc-drain_8s_linear_forwards] motion-reduce:animate-none"
                style={{ animationPlayState: paused ? 'paused' : 'running' }}
              />
            </div>
          )}
        </div>
      )
    }
  }
  return (
    <div
      role="status"
      aria-live="polite"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => e.currentTarget.contains(e.relatedTarget) || setPaused(false)}
      className="empty:hidden"
    >
      {body}
    </div>
  )
}
