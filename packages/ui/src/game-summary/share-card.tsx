import type { MatchParticipant, Rank } from '@towerdive/shared'
import { type Ref, useLayoutEffect, useRef, useState } from 'react'
import { TowerMark } from '../components/brand.tsx'
import { artSrc } from '../components/riot-art.tsx'
import { championRegion } from '../lib/champion-region.ts'
import { duration, ordinal, platformLabel, rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import {
  cardDate,
  compact,
  type GameSummaryRecord,
  isArena,
  kdaRatio,
  killPart,
  lpText,
  multiKillName,
  queueName,
  rankMove,
} from './model.ts'

export const CARD_W = 1080
export const CARD_H = 900
/** The champion's art for the card: Data Dragon id, the splash skin and its name (from `getChampionArt`). */
export type CardArt = { id: string; name: string; skin: number; skinName: string }

/**
 * The 1080×900 share card (docs/DESIGN_SCREENS.md "End-game summary"): splash on top in the skin you played, the result stamped over
 * it, then your Riot ID and rank, a hero KDA with five stats, and items. Coloured by the champion's region theme.
 * The player supplies the team award or overall placement; null when match data isn't available.
 * Rendered at full size and scaled to its container; `cardRef` is the unscaled node the PNG export paints.
 */
export function ShareCard({
  record,
  art,
  player,
  reveal = true,
  cardRef,
}: {
  record: GameSummaryRecord
  art: CardArt | null
  player: MatchParticipant | null
  reveal?: boolean
  cardRef?: Ref<HTMLDivElement>
}) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(el.clientWidth / CARD_W)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { eog, account } = record
  const region = championRegion(eog.championId) ?? 'runeterra'
  const multi = multiKillName(eog.largestMultiKill)
  const move = rankMove(eog.rank, eog.lpDelta)
  return (
    <div
      ref={box}
      className="relative w-full overflow-hidden rounded-fc seam"
      style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }}
    >
      <div
        ref={cardRef}
        aria-hidden="true"
        data-theme={region}
        data-reveal={reveal || undefined}
        className="group/card absolute top-0 left-0 flex origin-top-left flex-col gap-[18px] overflow-hidden bg-ground font-sans text-fg [font-variant-numeric:normal]"
        style={{
          width: CARD_W,
          height: CARD_H,
          transform: `scale(${scale})`,
          visibility: scale ? undefined : 'hidden',
        }}
      >
        <CardBody record={record} art={art} player={player} />
      </div>
      <span className="sr-only">
        Share card: {eog.win ? 'Victory' : 'Defeat'} on {art?.name ?? 'your champion'}, {eog.kills}/{eog.deaths}/
        {eog.assists}
        {multi && `, ${multi}`}, {queueName(eog)}, {duration(eog.durationSec)}. {account.gameName}#{account.tagLine}.
        {move && eog.rank && ` ${move} to ${rankLabel(eog.rank)}.`}
      </span>
    </div>
  )
}

function CardBody({
  record,
  art,
  player,
}: {
  record: GameSummaryRecord
  art: CardArt | null
  player: MatchParticipant | null
}) {
  const { eog, account } = record
  const arena = isArena(eog)
  const win = arena ? (eog.placement ?? 9) <= 4 : eog.win
  const tone = win ? 'text-win' : 'text-loss'
  const lp = lpText(eog.lpDelta)
  const move = rankMove(eog.rank, eog.lpDelta)
  const multi = multiKillName(eog.largestMultiKill)
  const min = eog.durationSec / 60
  const cells: [string, string, string?][] = arena
    ? [
        ['Damage', compact(eog.damage)],
        ['Gold', compact(eog.gold)],
        ['Placement', ordinal(eog.placement ?? 0), 'of 8'],
        ['Length', duration(eog.durationSec)],
      ]
    : [
        ['CS', String(eog.cs), `${(eog.cs / min).toFixed(1)}/min`],
        ['Damage', compact(eog.damage)],
        ['Gold', compact(eog.gold)],
        ['Kill part.', killPart(eog)],
        ['Vision', String(eog.visionScore)],
      ]
  return (
    <>
      <div className="relative min-h-[200px] flex-[1_1_auto] overflow-hidden">
        <Splash art={art} />
        <div
          aria-hidden="true"
          // --fc-ground, not --color-ground: @theme inline resolves the latter at :root, so it misses the region theme.
          className="absolute inset-0 bg-[linear-gradient(0deg,var(--fc-ground)_2%,transparent_55%),linear-gradient(180deg,color-mix(in_oklab,var(--fc-ground)_70%,transparent),transparent_25%)]"
        />
        <div className="absolute top-9 right-12 left-12 z-10 flex items-center justify-between">
          <span className="flex items-center gap-3">
            <TowerMark className="h-[34px] w-[24px]" />
            <span className="font-label text-[34px] leading-none font-bold tracking-[-0.01em]">
              tower<span className="text-accent">dive</span>
            </span>
          </span>
          <span className="text-[24px] text-fg-sub">{cardDate(eog.endedAt)}</span>
        </div>
        <div className="absolute right-12 bottom-2 left-12 z-10">
          <div
            className={cn(
              'flex items-center gap-[22px] font-label text-[150px] leading-none font-bold group-data-reveal/card:animate-[fc-stamp_450ms_250ms_var(--ease-out-expo)_backwards]',
              tone,
            )}
          >
            {arena && (
              <span
                aria-hidden="true"
                className={cn('shrink-0 bg-current', win ? 'size-10 rounded-full' : 'size-[34px] rotate-45')}
              />
            )}
            {arena ? ordinal(eog.placement ?? 0) : win ? 'Victory' : 'Defeat'}
            {multi && (
              <span className="ml-auto shrink-0 self-end rounded-[8px] bg-warn/16 px-4 py-1 text-[34px] leading-none tracking-[0.08em] text-warn uppercase">
                {multi}
              </span>
            )}
          </div>
          <div className="mt-5 truncate text-[28px] text-fg-sub">
            <b className="font-semibold text-fg">{queueName(eog)}</b> · {duration(eog.durationSec)}
            {art && ` · ${art.skinName}`}
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-[18px] px-12 group-data-reveal/card:animate-[fc-appear_400ms_400ms_backwards]">
        <div className="flex min-w-0 items-center gap-4 text-[28px]">
          {eog.rank && (
            <span className="size-16 shrink-0 overflow-hidden">
              <img
                src={artSrc.emblem(eog.rank.tier)}
                alt=""
                crossOrigin="anonymous"
                // Emblem art has wide transparent margins; zoom to the crest (as RankEmblem does).
                className="size-full scale-[4] object-contain"
              />
            </span>
          )}
          <div className="min-w-0">
            <div className="truncate font-label text-[38px] leading-[1.2] font-bold">
              {account.gameName} <span className="font-semibold text-fg-faint">#{account.tagLine}</span>
            </div>
            <div className="text-[24px] text-fg-sub">
              {move && (
                <b className={cn('font-semibold', move === 'Promoted' ? 'text-win' : 'text-loss')}>{move} to </b>
              )}
              {eog.rank
                ? `${rankLabel(eog.rank)} · ${eog.rank.lp} LP`
                : (platformLabel[account.platform ?? ''] ?? account.platform ?? '')}
            </div>
          </div>
          {lp && <div className={cn('ml-[18px] shrink-0 font-label text-[32px] font-bold', tone)}>{lp}</div>}
          <div className="ml-auto shrink-0">
            {player !== null &&
              (player.award ? (
                <span
                  className={cn(
                    'rounded-[6px] px-3 py-0.5 font-label text-[26px] font-bold tracking-[0.1em] uppercase',
                    player.award === 'MVP' ? 'bg-warn/16 text-warn' : 'bg-valor/16 text-valor',
                  )}
                >
                  {player.award}
                </span>
              ) : (
                <span className="rounded-[6px] bg-seam px-3 py-0.5 text-[26px] font-semibold text-fg-sub">
                  {ordinal(player.placement)}
                </span>
              ))}
          </div>
        </div>
        <div className="flex items-end gap-10">
          <div className="shrink-0 font-label text-[120px] leading-[0.9] font-bold">
            {eog.kills}/{eog.deaths}/{eog.assists}
            <small className="mt-2.5 block font-sans text-[26px] font-semibold text-fg-sub">
              {kdaRatio(eog).toFixed(1)} KDA ratio
            </small>
          </div>
          <dl className="grid grid-cols-[repeat(3,auto)] gap-x-10 gap-y-2.5">
            {cells.map(([label, value, sub]) => (
              <div key={label}>
                <dt className="font-label text-[20px] font-semibold tracking-[0.1em] text-fg-faint uppercase">
                  {label}
                </dt>
                <dd className="font-label text-[40px] leading-[1.05] font-bold">{value}</dd>
                {sub && <dd className="text-[20px] text-fg-sub">{sub}</dd>}
              </div>
            ))}
          </dl>
        </div>
        <ul aria-label="Items" className="flex gap-2.5">
          {eog.items.slice(0, 7).map((id, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: item slots are positional
            <li key={i} className={cn(i === 6 && 'ml-3')}>
              {id ? (
                <img
                  src={artSrc.item(id)}
                  alt=""
                  crossOrigin="anonymous"
                  className="block size-[72px] rounded-[8px] bg-raised"
                />
              ) : (
                <span className="block size-[72px] rounded-[8px] border-2 border-dashed border-seam bg-raised" />
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

const rankLabel = (r: NonNullable<GameSummaryRecord['eog']['rank']>) =>
  rankName({ tier: r.tier as Rank['tier'], division: r.division as Rank['division'] })

/** The skin splash; a failed skin falls back to the default splash, then to the plain ground. */
function Splash({ art }: { art: CardArt | null }) {
  const [skin, setSkin] = useState<number | null>(art?.skin ?? null)
  const [shown, setShown] = useState(art?.skin ?? null)
  if (shown !== (art?.skin ?? null)) {
    setShown(art?.skin ?? null)
    setSkin(art?.skin ?? null)
  }
  if (!art || skin === null) return null
  return (
    <img
      key={`${art.id}_${skin}`}
      src={artSrc.splash(art.id, skin)}
      alt=""
      crossOrigin="anonymous"
      decoding="async"
      onError={() => setSkin((s) => (s ? 0 : null))}
      className="absolute inset-0 size-full object-cover object-[50%_20%] group-data-reveal/card:animate-[fc-wipe_700ms_var(--ease-out-expo)_backwards]"
    />
  )
}
