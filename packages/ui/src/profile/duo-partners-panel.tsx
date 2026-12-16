import type { DuoPartner } from '@towerdive/shared'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon, ProfileIcon, RankEmblem } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { pct, rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import type { OpenProfile } from './match-detail.tsx'

/**
 * Overview sidebar "Duo partners" (SPEC §3.1): players on the owner's team in 5+ of their newest 20 ranked games.
 * Each row opens the partner's profile; figures under 10 games together are dimmed.
 */
export function DuoPartnersPanel({
  duos,
  onOpenProfile,
}: {
  duos: readonly DuoPartner[]
  onOpenProfile?: OpenProfile | undefined
}) {
  return (
    <Panel title="Duo partners">
      {duos.length === 0 ? (
        <p className="px-4 py-3.5 text-13 text-fg-sub">No regular duo in your last 20 ranked games.</p>
      ) : (
        <ul>
          {duos.map((d, i) => (
            <li key={d.puuid ?? `${d.riotId.gameName}#${d.riotId.tagLine}`} className={cn(i > 0 && 'seam-t')}>
              <Row d={d} onOpenProfile={onOpenProfile} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** Two partner rows (avatar, name, record bar, champion icons) while the profile loads. */
export function DuoPartnersSkeleton() {
  return (
    <Panel title="Duo partners" busy>
      <ul>
        {[0, 1].map((i) => (
          <li key={i} className={cn('flex flex-wrap items-center gap-2.5 px-4 py-2.5', i > 0 && 'seam-t')}>
            <Skeleton className="size-9 shrink-0 rounded-fc" />
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-2.5 w-24" />
            </span>
            <span className="flex w-[92px] shrink-0 flex-col items-end gap-1.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-1.5 w-full" />
            </span>
            <span className="flex basis-full gap-1.5 pl-[46px]">
              {[0, 1, 2].map((c) => (
                <Skeleton key={c} className="size-[22px] rounded-[4px]" />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function Row({ d, onOpenProfile }: { d: DuoPartner; onOpenProfile?: OpenProfile | undefined }) {
  const { gameName, tagLine } = d.riotId
  const id = `${gameName}#${tagLine}`
  const cls = 'flex w-full flex-wrap items-center gap-2.5 px-4 py-2.5 text-left text-fg'
  const body = (
    <>
      <Avatar d={d} />
      <span className="min-w-0 flex-1">
        <span title={id} className="block truncate text-13 font-semibold">
          {gameName}
          <span className="font-normal text-fg-faint"> #{tagLine}</span>
        </span>
        <span className="block text-12 text-fg-faint tabular-nums">{d.games} games together</span>
      </span>
      <Record wins={d.wins} losses={d.losses} dim={d.games < 10} />
      <Champs champions={d.champions} />
    </>
  )
  return onOpenProfile ? (
    <button
      type="button"
      onClick={() => onOpenProfile(d.riotId)}
      className={cn(cls, 'cursor-pointer transition-colors duration-150 hover:bg-raised-2')}
    >
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** Profile icon (their initial when no source gave one) with the rank emblem on its bottom-left corner. */
function Avatar({ d }: { d: DuoPartner }) {
  return (
    <span className="relative shrink-0">
      {d.profileIconId === null ? (
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-fc bg-raised-2 label-caps text-13 text-fg-sub seam"
        >
          {d.riotId.gameName.slice(0, 1)}
        </span>
      ) : (
        <ProfileIcon iconId={d.profileIconId} size={36} />
      )}
      {d.rank && (
        <span
          role="img"
          aria-label={rankLabel(d.rank)}
          title={rankLabel(d.rank)}
          // 30px box = ~20px crest: the emblem art has wide transparent margins.
          className="absolute -bottom-[11px] -left-[11px]"
        >
          <RankEmblem tier={d.rank.tier} size={30} />
        </span>
      )}
    </span>
  )
}

const rankLabel = (r: NonNullable<DuoPartner['rank']>) => `${rankName(r)} · ${r.lp} LP`

/** Owner's win rate and W/L over a split bar: shape + text, never colour alone. */
function Record({ wins, losses, dim }: { wins: number; losses: number; dim: boolean }) {
  return (
    <span className="w-[92px] shrink-0 text-right tabular-nums">
      <span className={cn('block whitespace-nowrap', dim && 'opacity-60')}>
        <span className="text-13 font-semibold">{pct(wins, wins + losses)}</span>{' '}
        <span className="text-12 text-fg-faint">
          {wins}W {losses}L
        </span>
      </span>
      <span
        role="img"
        aria-label={`${wins} ${wins === 1 ? 'win' : 'wins'}, ${losses} ${losses === 1 ? 'loss' : 'losses'}`}
        className={cn('flex h-1.5 gap-0.5 overflow-hidden rounded-[3px]', dim && 'opacity-60')}
      >
        {wins > 0 && <span className="bg-win" style={{ flex: wins }} />}
        {losses > 0 && <span className="bg-loss" style={{ flex: losses }} />}
      </span>
    </span>
  )
}

/** Top 3 champions they played with the owner, then "+n". */
function Champs({ champions }: { champions: DuoPartner['champions'] }) {
  const more = champions.length - 3
  return (
    // Indented to the name column: 36px avatar + 10px gap.
    <span className="flex basis-full items-center gap-1.5 pl-[46px]">
      {champions.slice(0, 3).map((c) => (
        <span key={c.championId} title={c.championName} className="inline-flex">
          <ChampionIcon championId={c.championId} name={c.championName} size={22} />
        </span>
      ))}
      {more > 0 && (
        <span
          title={champions
            .slice(3)
            .map((c) => c.championName)
            .join(', ')}
          className="inline-grid h-5 place-items-center rounded-full bg-raised-2 px-1.5 text-11 text-fg-sub tabular-nums seam"
        >
          +{more}
        </span>
      )}
      <span className="sr-only">Played {champions.map((c) => c.championName).join(', ')}</span>
    </span>
  )
}
