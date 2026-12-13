import type { MergedBuild, Role } from '@towerdive/shared'
import { ArrowRight, Check, Download, LoaderCircle, RefreshCw, X } from 'lucide-react'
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
  kind: 'manual' | 'auto'
  /** Auto-import had no assigned role and used the champion's most-played one (D9). */
  mostPlayed: boolean
  /** Auto-import found no build for the locked champion: nothing was changed. */
  noBuild: boolean
  parts: Record<ImportPart, PartState>
}

/** Your champ-select champion (locked, else hovered), with the build auto-import / the banner would use. */
export type ChampPick = {
  key: number
  id: string
  name: string
  locked: boolean
  /** Null = no towerdive build for it (the banner hides). */
  role: Role | null
}

/** What the desktop shell gives the import UI (Runes header, champ-select banner, toast). Null on the web. */
export type DesktopImport = {
  pick: ChampPick | null
  /** Data Dragon id of the champion build page on screen (lowercased), else null. */
  viewing: string | null
  run: ImportRun | null
  importBuild: (build: MergedBuild, data: ChampionStatic) => void
  /** The banner's Import: the locked champion's build for its role. */
  importPick: () => void
  retry: (part: ImportPart) => void
  dismiss: () => void
  openBuild: (id: string, role?: Role | null) => void
  /** Opens Settings → Desktop app (the echo line's "Change"). */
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
  return inChampSelect && !!p?.locked && !!p.role && !onPage(ctx, p.id)
}

/**
 * Runes panel Import button + helper/echo row (D8). Only the button's enabled state and the helper's reason live
 * here; progress and results are the toast's.
 */
export function useRunesImport(
  b: MergedBuild | undefined,
  data: ChampionStatic,
): { button: ReactNode; row: ReactNode } | null {
  const ctx = use(DesktopImportContext)
  const desktop = useDesktopNav()
  const helpId = useId()
  if (!ctx || !desktop || !b) return null
  const { view, nav } = desktop
  const c = data.champion
  const p = ctx.pick
  let enabled = false
  let help: ReactNode
  if (view.kind === 'off' || view.kind === 'offline') help = 'Open League to import'
  else if (view.kind === 'error') help = 'Import needs the League client'
  else if (view.kind === 'connecting') help = 'Connecting to League…'
  else if (view.kind === 'connected') help = 'Join champ select to import'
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
  } else {
    enabled = !busy(ctx.run)
    help = `Runes, item set and spells for ${c.name} ${roleLabel[b.role]}`
  }
  const button = (
    <Button
      className={xs}
      disabled={!enabled}
      aria-busy={busy(ctx.run) || undefined}
      aria-describedby={helpId}
      onClick={(e) => {
        e.preventDefault() // inside the phone fold's <summary>: don't toggle it
        ctx.importBuild(b, data)
      }}
    >
      <Download aria-hidden="true" />
      Import
    </Button>
  )
  const row = (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-raised-2 px-4 py-[7px] text-12 text-fg-faint seam-b">
      <span id={helpId}>{help}</span>
      <span>
        Auto-import on lock-in:{' '}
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
  return { button, row }
}

/** Under the navbar in champ select: the locked champion, Open build + Import. Never says "Imported". */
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
  if (!ctx || !up) return null
  const p = ctx.pick as ChampPick & { role: Role }
  return (
    <div className="flex items-center gap-3 bg-[color-mix(in_oklab,var(--color-accent)_10%,var(--color-ground))] px-4 py-2 text-13 seam-t animate-[fc-drop-in_200ms_ease-out] md:px-10">
      <ChampionIcon championId={p.id} name={p.name} size={24} />
      <span className="min-w-0 truncate">
        <b className="font-semibold">{p.name} locked</b>{' '}
        <span className="text-fg-sub">· building for {roleLabel[p.role]}</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        <Button variant="ghost" className={xs} onClick={() => ctx.openBuild(p.id, p.role)}>
          Open build
          <ArrowRight aria-hidden="true" />
        </Button>
        <Button className={xs} disabled={busy(ctx.run)} aria-busy={busy(ctx.run) || undefined} onClick={ctx.importPick}>
          <Download aria-hidden="true" />
          Import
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
    const build = `${run.champion.name} ${roleLabel[run.role]}`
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
