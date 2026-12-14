import { useNavigate, useRouterState } from '@tanstack/react-router'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { type ChampionPageData, type Client, ddStatic } from '@towerdive/client'
import { type MergedBuild, type Role, resolveBuildVariants, type SkillOrder } from '@towerdive/shared'
import {
  type ChampionStatic,
  type ChampPick,
  type DesktopImport,
  DesktopImportContext,
  DesktopNavContext,
  IMPORT_PARTS,
  type ImportPart,
  type ImportRun,
  ImportToast,
  type LcuBuild,
  orderSpells,
  type PartState,
  pickBuild,
  ToastStack,
  toastsHeld,
  toLcuBuild,
} from '@towerdive/ui'
import { type ReactNode, use, useEffect, useRef, useState } from 'react'
import { useSkillOverlay, variantOrder } from './overlay.tsx'

/** `LcuError` from the Rust commands (docs/ARCHITECTURE.md "Desktop LCU"). */
type LcuError =
  | { kind: 'notConnected' }
  | { kind: 'notAllowed'; method: string; path: string }
  | { kind: 'http'; status: number; body: unknown }
  | { kind: 'network'; message: string }
  | { kind: 'rejected'; message: string }

const FAILED: Record<ImportPart, string> = {
  runes: "Rune page couldn't be written.",
  itemSet: "Item set couldn't be written.",
  spells: "Summoner spells couldn't be set.",
}

const NOUN: Record<ImportPart, string> = { runes: 'rune page', itemSet: 'item set', spells: 'spell pair' }

function reason(e: unknown, part: ImportPart): string {
  const err = e as Partial<LcuError> | null
  switch (err?.kind) {
    case 'notConnected':
      return "League isn't connected."
    case 'network':
      return "League didn't answer."
    case 'http':
      return `League refused it (${err.status}).`
    case 'rejected':
      if (err.message === 'no editable rune page') return 'None of your rune pages can be edited.'
      return err.message === 'no data' ? `This build has no ${NOUN[part]}.` : `League wouldn't take this ${NOUN[part]}.`
    default:
      return 'Something went wrong.'
  }
}

/** Outside Tauri (plain `vite`): fake the commands so every toast state can be seen. `?fail=itemSet`, `?full=1`, `?nobuild=1`. */
async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  if (isTauri()) return invoke<T>(cmd, args)
  const q = new URLSearchParams(window.location.search)
  await new Promise((r) => setTimeout(r, 700))
  const fail = q.get('fail')?.toLowerCase()
  if (fail && cmd.replaceAll('_', '').includes(fail)) throw { kind: 'network', message: 'fake' }
  return (cmd === 'lcu_import_runes' ? { replaced: q.get('full') ? 'Burst mid' : null } : null) as T
}

type Target = { lcu: LcuBuild; spells: [number, number] | null; data: ChampionStatic }

const fresh = (): Record<ImportPart, PartState> => ({
  runes: { state: 'wait' },
  itemSet: { state: 'wait' },
  spells: { state: 'wait' },
})

/**
 * Build import for the desktop: the Runes panel Import, the champ-select banner, auto-import on lock-in (D9) and
 * the toast. Lives inside the router (it navigates and knows which build page is open).
 */
export function ImportProvider({ api, children }: { api: Client; children: ReactNode }) {
  const nav = use(DesktopNavContext)
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const viewing = /^\/champions\/([^/]+)$/.exec(pathname)?.[1]?.toLowerCase() ?? null

  const cs = nav?.lcu.state === 'connected' && nav.lcu.phase === 'ChampSelect' ? (nav.lcu.champSelect ?? null) : null
  const key = cs?.championId ?? 0

  const [champs, setChamps] = useState<Record<number, { id: string; name: string }> | null>(null)
  useEffect(() => {
    ddStatic()
      .then((dd) => setChamps(Object.fromEntries(dd.champions.map((c) => [Number(c.key), { id: c.id, name: c.name }]))))
      .catch(console.error)
  }, [])
  const champ = key ? champs?.[key] : undefined

  // The picked champion's builds (banner role, banner Import, auto-import). `data` null = no build / api down.
  const [page, setPage] = useState<{ key: number; data: ChampionPageData | null } | null>(null)
  useEffect(() => {
    if (!champ) return
    let live = true
    const fake = !isTauri() && new URLSearchParams(window.location.search).has('nobuild')
    ;(fake ? Promise.resolve(null) : api.getChampionPage(champ.id)).then(
      (data) => live && setPage({ key, data }),
      () => live && setPage({ key, data: null }),
    )
    return () => {
      live = false
    }
  }, [api, champ, key])
  const picked = page?.key === key ? page.data : null
  const pickedBuild = picked && pickBuild(picked.builds, cs?.assignedPosition ?? null)
  const pickedVariants =
    picked && pickedBuild ? resolveBuildVariants(pickedBuild.build, picked.data).standard.slice(0, 3) : []

  const [importedVariantId, setImportedVariantId] = useState<string | null>(null)
  // The imported variant's skill order (its build may be another role's, from the build page).
  const [importedOrder, setImportedOrder] = useState<SkillOrder | null>(null)
  useEffect(() => {
    if (!cs?.locked || !key) {
      setImportedVariantId(null)
      setImportedOrder(null)
    }
  }, [cs?.locked, key])
  // In-game skill overlay: the order resolved at lock-in (imported variant, else the role's top build).
  useSkillOverlay(
    api,
    cs?.locked && champ && picked && pickedBuild
      ? { champion: champ.id, order: importedOrder ?? variantOrder(pickedBuild.build, picked.data, null) }
      : null,
  )

  const pick: ChampPick | null =
    cs && champ
      ? {
          key,
          ...champ,
          locked: cs.locked,
          role: pickedBuild?.build.role ?? null,
          variants: pickedVariants.map((v) => ({
            id: v.id,
            name: v.name,
            wr: v.games > 0 ? (100 * v.wins) / v.games : 50,
          })),
          importedVariantId,
        }
      : null

  const [run, setRun] = useState<ImportRun | null>(null)
  const [bannerShown, setBannerShown] = useState(false)
  const seq = useRef(0)
  const target = useRef<Target | null>(null)

  const setPart = (id: number, part: ImportPart, s: PartState) =>
    setRun((r) => (r && r.id === id ? { ...r, parts: { ...r.parts, [part]: s } } : r))

  async function runParts(id: number, parts: readonly ImportPart[]) {
    const t = target.current
    if (!t) return
    const name = t.lcu.name
    for (const part of parts) {
      setPart(id, part, { state: 'busy' })
      try {
        let text: string
        if (part === 'runes') {
          if (!t.lcu.runePage) throw { kind: 'rejected', message: 'no data' }
          const r = await call<{ replaced: string | null }>('lcu_import_runes', { page: t.lcu.runePage })
          text = r.replaced
            ? `Replaced your selected page "${r.replaced}" with "${name}" (pages full)`
            : `Rune page "${name}" set`
        } else if (part === 'itemSet') {
          const sets = t.lcu.itemSets
          if (!sets.length) throw { kind: 'rejected', message: 'no data' }
          await call('lcu_import_item_set', { championKey: t.data.champion.key, sets })
          text =
            sets.length === 1
              ? `Item set "${sets[0]?.title}" added`
              : `${sets.length} item sets "${name} #1–${sets.length}" added`
        } else {
          if (!t.spells) throw { kind: 'rejected', message: 'no data' }
          const [a, b] = t.spells
          await call('lcu_import_spells', { spell1Id: a, spell2Id: b })
          const n = (s: number) => t.data.spells[s]?.name ?? `Spell ${s}`
          text = `${n(a)} + ${n(b)} set`
        }
        setPart(id, part, { state: 'ok', text })
      } catch (e) {
        console.warn('import', part, e)
        setPart(id, part, { state: 'bad', text: `${FAILED[part]} ${reason(e, part)}` })
      }
    }
  }

  function start(
    build: MergedBuild,
    data: ChampionStatic,
    kind: ImportRun['kind'],
    mostPlayed: boolean,
    variantId?: string,
  ) {
    const lcu = toLcuBuild(build, data, undefined, variantId)
    const resolvedId = variantId ?? resolveBuildVariants(build, data).standard[0]?.id ?? null
    setImportedVariantId(resolvedId)
    setImportedOrder(variantOrder(build, data, resolvedId))
    target.current = {
      lcu,
      data,
      spells: lcu.spells && orderSpells(lcu.spells, [cs?.spell1Id ?? 0, cs?.spell2Id ?? 0], nav?.flashKey),
    }
    const id = ++seq.current
    setRun({
      id,
      champion: { id: data.champion.id, name: data.champion.name },
      role: build.role,
      ...(lcu.variantName ? { variantName: lcu.variantName } : {}),
      kind,
      mostPlayed,
      noBuild: false,
      parts: fresh(),
    })
    void runParts(id, IMPORT_PARTS)
  }

  // D9: auto-import once per lock-in, when the setting is on. The build may load after the lock.
  const prevLocked = useRef(false)
  const pending = useRef<number | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: start reads the same render's state
  useEffect(() => {
    const locked = !!cs?.locked
    if (locked && !prevLocked.current && nav?.autoImport && key) pending.current = key
    if (!locked) pending.current = null
    prevLocked.current = locked
    if (pending.current !== key || page?.key !== key || !champ) return
    pending.current = null
    if (picked && pickedBuild) {
      start(pickedBuild.build, picked.data, 'auto', pickedBuild.mostPlayed)
    } else {
      // shortcut: an api failure reads as "no build" too; give it its own copy if it shows up in practice.
      setRun({
        id: ++seq.current,
        champion: champ,
        role: 'MIDDLE',
        kind: 'auto',
        mostPlayed: false,
        noBuild: true,
        parts: fresh(),
      })
    }
  }, [cs?.locked, key, page, champ, nav?.autoImport])

  const openBuild = (id: string, role?: Role | null, variantId?: string | null) => {
    const q = new URLSearchParams()
    if (role) q.set('role', role)
    if (variantId) q.set('build', variantId)
    const qs = q.toString()
    void navigate({ href: `/champions/${id}${qs ? `?${qs}` : ''}` })
  }

  const ctx: DesktopImport = {
    pick,
    viewing,
    run,
    importVariant: (build, data, variantId) => {
      if (!nav?.autoImport || !cs?.locked || key !== data.champion.key) return
      start(build, data, 'auto', false, variantId)
    },
    selectBannerVariant: (variantId) => {
      if (!picked || !pickedBuild) return
      if (nav?.autoImport && cs?.locked) {
        start(pickedBuild.build, picked.data, 'auto', pickedBuild.mostPlayed, variantId)
      } else if (champ) {
        openBuild(champ.id, pickedBuild.build.role, variantId)
      }
    },
    importNow: (build, data, variantId) => start(build, data, 'manual', false, variantId),
    onChampSelect: pathname === '/champ-select',
    openChampSelect: () => void navigate({ to: '/champ-select' }),
    retry: (part) => {
      if (!run) return
      void runParts(run.id, [part])
    },
    dismiss: () => setRun(null),
    openBuild,
    openSettings: () => navigate({ href: '/settings#settings-desktop' }),
    bannerShown,
    setBannerShown,
  }
  return (
    <DesktopImportContext value={ctx}>
      {children}
      <ToastStack held={!!nav && toastsHeld(nav.quiet, nav.lcu)}>
        <ImportToast />
      </ToastStack>
    </DesktopImportContext>
  )
}
