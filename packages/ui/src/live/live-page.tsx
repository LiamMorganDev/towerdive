import {
  LIVE_IDLE_CACHE_MS,
  type LiveGame,
  type LiveParticipant,
  liveMapLabel,
  liveQueueLabel,
  type Rank,
  type RiotId,
  type Role,
  type Team,
} from '@towerdive/shared'
import { CloudOff } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Icon } from '../components/icon.tsx'
import { IconLink } from '../components/icon-link.tsx'
import { LowSampleTag } from '../components/low-sample.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { platformLabel, rankName, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { runeHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { DISCLAIMER } from '../stats/parts.tsx'
import { AppLink, champHref, type Navigate } from '../tiers/parts.tsx'
import { type LiveStatic, masteryText, useGameClock } from './parts.tsx'

export type LiveState =
  | { status: 'loading' }
  | { status: 'none'; checkedAt: string }
  | { status: 'game'; game: LiveGame }
  | { status: 'error' }
  | { status: 'not_found' }

export type LivePageProps = {
  /** Whose game: the looked-up player. */
  riotId: RiotId
  state: LiveState
  art: LiveStatic | null
  /** Asks the api again (Check again, Refresh, Try again, and the not-in-game auto re-check). */
  onCheck: () => void
  /** `/profile/...` href for a player. */
  profileHref: (riotId: RiotId) => string
  onNavigate?: Navigate | undefined
}

const DD = 'https://ddragon.leagueoflegends.com/cdn'
/** Not in a game: re-check this often while the page is open (the api answers from its 30 s cache in between). */
export const RECHECK_MS = LIVE_IDLE_CACHE_MS

export function LivePage(props: LivePageProps) {
  const { state, riotId } = props
  return (
    <div className="min-h-dvh">
      <TopNav current="live" onNavigate={props.onNavigate} />
      <main className="mx-auto min-w-0 max-w-[1440px] px-4 py-4 md:px-10 md:py-6">
        {state.status === 'loading' && <LiveSkeleton />}
        {state.status === 'none' && <NotInGame riotId={riotId} checkedAt={state.checkedAt} onCheck={props.onCheck} />}
        {state.status === 'error' && (
          <Message
            title="Couldn't reach Riot."
            body="The live game lookup failed. Riot's servers or our key may be down; nothing on your side."
            onCheck={props.onCheck}
          />
        )}
        {state.status === 'not_found' && (
          <Message
            title={`No player called ${riotId.gameName}#${riotId.tagLine}.`}
            body="Check the spelling and region."
          />
        )}
        {state.status === 'game' && <Game {...props} game={state.game} />}
      </main>
      <footer className="px-4 py-6 text-[11px] leading-snug text-fg-faint seam-t md:px-10">
        <p className="mx-auto max-w-[1440px]">{DISCLAIMER}</p>
      </footer>
    </div>
  )
}

function Message({ title, body, onCheck }: { title: string; body: string; onCheck?: () => void }) {
  return (
    <div role="alert" className="rounded-fc bg-raised px-4 py-12 text-center seam panel-rim">
      <CloudOff aria-hidden="true" className="mx-auto mb-2 size-6 text-fg-faint" />
      <h1 className="mb-1.5 font-label text-24 font-bold">{title}</h1>
      <p className="mx-auto mb-4 max-w-[46ch] text-fg-sub">{body}</p>
      {onCheck && <Button onClick={onCheck}>Try again</Button>}
    </div>
  )
}

/** Not in a game: cheeky line, a countdown to the automatic re-check, Check again. */
function NotInGame({ riotId, checkedAt, onCheck }: { riotId: RiotId; checkedAt: string; onCheck: () => void }) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    const due = Date.parse(checkedAt) + RECHECK_MS
    let fired = false // once per answer: the next one brings a new checkedAt
    const tick = () => {
      const s = Math.max(0, Math.ceil((due - Date.now()) / 1000))
      setLeft(s)
      if (s === 0 && !fired) {
        fired = true
        onCheck()
      }
    }
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [checkedAt, onCheck])
  const at = new Date(checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <div role="status" className="px-4 py-12 text-center">
      <h1 className="mb-1.5 font-label text-24 font-bold">Not in a game right now.</h1>
      <p className="mx-auto mb-4 max-w-[46ch] text-fg-sub">
        {riotId.gameName}#{riotId.tagLine} is between games (or in queue). Riot only lists a game once it has loaded in.
      </p>
      <p className="-mt-2 mb-4 text-12 text-fg-faint" suppressHydrationWarning>
        {left === null ? `Last checked ${at}` : `Checking again in ${left} s · last checked ${at}`}
      </p>
      <Button onClick={onCheck}>Check again</Button>
    </div>
  )
}

function LiveSkeleton() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Looking for the game…</span>
      <Skeleton className="mb-3 h-7 w-64" />
      <Skeleton className="mb-5 h-3 w-80 max-w-full" />
      <div className="flex flex-col gap-4">
        {[0, 1].map((p) => (
          <div key={p} className="overflow-hidden rounded-fc bg-raised seam">
            <div className="flex h-11 items-center bg-raised-2 px-4 seam-b">
              <Skeleton className="h-3 w-24" />
            </div>
            {[0, 1, 2, 3, 4].map((r) => (
              <div
                key={r}
                className="grid grid-cols-[32px_1.6fr_1.2fr_1fr] items-center gap-3 px-4 py-2.5 not-last:seam-b"
              >
                <Skeleton className="size-8" />
                <Skeleton className="h-3" />
                <Skeleton className="h-3 w-[70%]" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── The game ── */

const TEAM_LABEL: Record<Team, string> = { BLUE: 'Blue side', RED: 'Red side' }

function SideSquare({ team }: { team: Team }) {
  return (
    <span
      aria-hidden="true"
      className={cn('size-2.5 shrink-0 rounded-[2px]', team === 'BLUE' ? 'bg-win' : 'bg-loss')}
    />
  )
}

function Game({ game, art, riotId, onCheck, profileHref, onNavigate }: LivePageProps & { game: LiveGame }) {
  const time = useGameClock(game.startedAt)
  const me = game.participants.find((p) => p.subject)
  const blue = game.participants.filter((p) => p.team === 'BLUE')
  const red = game.participants.filter((p) => p.team === 'RED')
  const supported = blue.length <= 5 && red.length <= 5 && blue.length + red.length === game.participants.length
  const queue = (game.queueId !== null && liveQueueLabel[game.queueId]) || 'Custom game'
  const map = liveMapLabel[game.mapId] ?? 'Custom map'
  const bans = (t: Team) => game.bans.filter((b) => b.team === t)

  return (
    <>
      {/* Subject card: the looked-up player's champion and rank, the game's queue, map, clock. */}
      <section
        aria-label="Game"
        data-enter=""
        className="mb-4 flex flex-wrap items-center gap-4 rounded-fc bg-raised p-4 seam panel-rim"
      >
        {me && (
          <ChampionIcon
            championId={me.championId}
            name={me.championName}
            size={64}
            link={{ href: champHref(me.championId, me.role ?? undefined), onNavigate, tabIndex: -1 }}
          />
        )}
        <div className="min-w-0">
          <h1 className="font-label text-24 leading-none font-bold [overflow-wrap:anywhere] md:text-30">
            {riotId.gameName}
            <span className="font-semibold text-fg-sub">#{riotId.tagLine}</span>
          </h1>
          {me && (
            <p className="mt-1 text-fg-sub">
              <SubjectLine p={me} onNavigate={onNavigate} />
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 md:ml-auto">
          <span className="label-caps text-13">{queue}</span>
          <span className="text-fg-sub">
            {map} · {platformLabel[game.platform] ?? game.platform}
          </span>
          <span>
            <span className="font-label text-20 leading-none font-bold" suppressHydrationWarning>
              {game.startedAt ? (time ?? '—') : 'Loading in'}
            </span>{' '}
            {game.startedAt && <span className="text-12 text-fg-faint">in game</span>}
          </span>
          <Button variant="outline" onClick={onCheck}>
            Refresh
          </Button>
        </div>
      </section>

      {!supported ? (
        <div className="rounded-fc bg-raised px-4 py-10 text-center text-fg-sub seam">
          This game mode has more than two teams; the live page only shows two-team games.
        </div>
      ) : (
        <>
          {/* lg+: lane pairs, blue left, red right, bans in the header. */}
          <section
            aria-label="Teams"
            className="overflow-hidden rounded-fc bg-raised seam panel-rim max-lg:hidden"
            data-enter=""
          >
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 bg-raised-2 px-4 py-1.5 seam-b">
              <span className="flex items-center gap-2.5">
                <span className="flex items-center gap-2 label-caps text-13">
                  <SideSquare team="BLUE" />
                  {TEAM_LABEL.BLUE}
                </span>
                <Bans bans={bans('BLUE')} art={art} onNavigate={onNavigate} />
              </span>
              <span className="flex items-center gap-2.5">
                <Bans bans={bans('RED')} art={art} onNavigate={onNavigate} />
                <span className="flex items-center gap-2 label-caps text-13">
                  {TEAM_LABEL.RED}
                  <SideSquare team="RED" />
                </span>
              </span>
            </div>
            {Array.from({ length: Math.max(blue.length, red.length) }, (_, i) => {
              const b = blue[i]
              const r = red[i]
              const role = b?.role ?? r?.role ?? null
              return (
                <div
                  key={b?.championKey ?? r?.championKey ?? i}
                  className={cn('grid grid-cols-[1fr_56px_1fr] items-center', i > 0 && 'seam-t')}
                >
                  {b ? <PairHalf p={b} art={art} profileHref={profileHref} onNavigate={onNavigate} /> : <span />}
                  <span className="text-center label-caps text-11 text-fg-faint">{role ? shortRole[role] : ''}</span>
                  {r ? <PairHalf p={r} art={art} profileHref={profileHref} onNavigate={onNavigate} mirror /> : <span />}
                </div>
              )
            })}
            {game.mapId === 11 && (
              <p className="px-4 py-2 text-[11px] leading-snug text-fg-faint seam-t">
                Roles guessed from Smite and each champion's main role.
              </p>
            )}
          </section>

          {/* Below lg: one panel per team, two-line rows. */}
          <div className="flex flex-col gap-4 lg:hidden">
            {(['BLUE', 'RED'] as const).map((t) => (
              <section
                key={t}
                aria-label={TEAM_LABEL[t]}
                className="overflow-hidden rounded-fc bg-raised seam panel-rim"
              >
                <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 bg-raised-2 px-4 py-1.5 seam-b">
                  <span className="flex items-center gap-2 label-caps text-13">
                    <SideSquare team={t} />
                    {TEAM_LABEL[t]}
                  </span>
                  <Bans bans={bans(t)} art={art} onNavigate={onNavigate} />
                </div>
                {(t === 'BLUE' ? blue : red).map((p, i) => (
                  <PhoneRow
                    key={p.championKey}
                    first={i === 0}
                    p={p}
                    art={art}
                    profileHref={profileHref}
                    onNavigate={onNavigate}
                  />
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}

const shortRole: Record<Role, string> = { TOP: 'Top', JUNGLE: 'Jgl', MIDDLE: 'Mid', BOTTOM: 'Bot', UTILITY: 'Sup' }

/** "Ahri · Mid · Diamond IV 30 LP · 42 games on Ahri this season (60%)" */
function SubjectLine({ p, onNavigate }: { p: LiveParticipant; onNavigate?: Navigate | undefined }) {
  const rest: string[] = []
  if (p.role) rest.push(roleLabel[p.role])
  rest.push(p.rank ? `${rankName(p.rank)} ${p.rank.lp} LP` : 'Unranked')
  if (p.record?.games)
    rest.push(
      `${p.record.games} ${p.record.games === 1 ? 'game' : 'games'} on ${p.championName} this season (${Math.round((p.record.wins * 100) / p.record.games)}%)`,
    )
  return (
    <>
      <AppLink
        href={champHref(p.championId, p.role ?? undefined)}
        onNavigate={onNavigate}
        className="font-semibold text-fg hover:underline"
      >
        {p.championName}
      </AppLink>
      {rest.length > 0 && ` · ${rest.join(' · ')}`}
    </>
  )
}

function Bans({
  bans,
  art,
  onNavigate,
}: {
  bans: LiveGame['bans']
  art: LiveStatic | null
  onNavigate?: Navigate | undefined
}) {
  if (!bans.length) return null
  return (
    <ul className="flex items-center gap-1.5" aria-label="Bans">
      {bans.map((b) => {
        const c = art?.champions[b.championKey]
        const name = c?.name ?? `Champion ${b.championKey}`
        return (
          <li key={b.championKey} className="relative inline-flex opacity-75 grayscale">
            {c ? (
              <ChampionIcon
                championId={c.id}
                name={name}
                size={24}
                link={{ href: champHref(c.id), name: `Banned: ${name}`, onNavigate }}
              />
            ) : (
              <>
                <ChampionIcon championId={String(b.championKey)} name={name} size={24} />
                <span className="sr-only">Banned: {name}</span>
              </>
            )}
            <span
              aria-hidden="true"
              className="absolute inset-0 bg-[linear-gradient(135deg,transparent_46%,var(--color-loss)_47%_53%,transparent_54%)]"
            />
          </li>
        )
      })}
    </ul>
  )
}

function Kit({
  p,
  art,
  onNavigate,
}: {
  p: LiveParticipant
  art: LiveStatic | null
  onNavigate?: Navigate | undefined
}) {
  const spell = (id: number) => {
    const s = art?.spells[id]
    return <Icon src={`${DD}/${art?.version}/img/spell/${s?.image}`} name={s?.name ?? `Spell ${id}`} size={16} />
  }
  // `link`: keystones have a rune page; the secondary tree doesn't.
  const rune = (id: number | null, link?: boolean) => {
    const r = id === null ? undefined : art?.runes[id]
    if (!r || id === null) return <span className="size-4 rounded-full bg-seam" />
    const icon = <Icon src={`${DD}/img/${r.icon}`} name={r.name} size={16} round title={!link} decorative={link} />
    return link ? (
      <IconLink href={runeHref(id, r.name)} name={r.name} size={16} onNavigate={onNavigate} className="rounded-full">
        {icon}
      </IconLink>
    ) : (
      icon
    )
  }
  return (
    <span className="flex shrink-0 items-center gap-1">
      <ChampionIcon
        championId={p.championId}
        name={p.championName}
        size={32}
        link={{ href: champHref(p.championId, p.role ?? undefined), onNavigate }}
      />
      <span className="grid gap-0.5">
        {spell(p.spells[0])}
        {spell(p.spells[1])}
      </span>
      <span className="grid gap-0.5">
        {rune(p.keystone, true)}
        {rune(p.subStyle)}
      </span>
    </span>
  )
}

function Name({
  p,
  profileHref,
  onNavigate,
}: {
  p: LiveParticipant
  profileHref: LivePageProps['profileHref']
  onNavigate?: Navigate | undefined
}) {
  if (p.hidden || !p.riotId)
    return (
      <span className="block min-w-0">
        <span className="block truncate font-semibold text-fg-sub">Hidden player</span>
        <span className="block truncate text-12 text-fg-faint">
          <AppLink
            href={champHref(p.championId, p.role ?? undefined)}
            onNavigate={onNavigate}
            className="hover:text-fg hover:underline"
          >
            {p.championName}
          </AppLink>
          {' · the game hides this player'}
        </span>
      </span>
    )
  return (
    <AppLink
      href={profileHref(p.riotId)}
      onNavigate={onNavigate}
      className="block truncate font-semibold text-fg hover:underline"
    >
      {p.riotId.gameName}
      <span className="font-normal text-fg-faint">#{p.riotId.tagLine}</span>
    </AppLink>
  )
}

const rankLine = (r: Rank | null) => (r ? `${rankName(r)} · ${r.lp} LP` : 'Unranked')

/** Rank cell A: "Emerald III · 12 LP" over "53% · 116g" (ranked Solo/Duo W/L). */
function RankCell({ p }: { p: LiveParticipant }) {
  if (p.hidden) return null
  const r = p.rank
  const g = r ? r.wins + r.losses : 0
  return (
    <>
      <span className={cn('block truncate', !r && 'text-fg-sub')}>{rankLine(r)}</span>
      {r && g > 0 && (
        <span className="block text-12 text-fg-faint">
          {Math.round((r.wins * 100) / g)}% · {g}g
        </span>
      )}
    </>
  )
}

/** Champion record B: "59%" + bar + "20–14" (+ Low), or mastery when there's no record (7C), or "—". */
function RecordCell({ p }: { p: LiveParticipant }) {
  if (p.hidden) return <span className="text-fg-faint">—</span>
  const rec = p.record
  if (!rec?.games) {
    return p.mastery ? (
      <span className="block">
        <span className="text-fg-sub">{masteryText(p.mastery)}</span>
        <span className="block text-12 text-fg-faint">mastery</span>
      </span>
    ) : (
      <span className="text-fg-faint">—</span>
    )
  }
  const pc = Math.round((rec.wins * 100) / rec.games)
  return (
    <span
      className="inline-flex items-center whitespace-nowrap"
      title={`${rec.games} ranked games on ${p.championName} this season`}
    >
      <span className="font-semibold">{pc}%</span>
      <span aria-hidden="true" className="mx-1.5 inline-block h-1.5 w-11 overflow-hidden rounded-[3px] bg-seam">
        <span className="block h-full bg-win" style={{ width: `${pc}%` }} />
      </span>
      <span className="text-12 text-fg-faint">
        <span className="sr-only">
          {rec.wins} wins, {rec.games - rec.wins} losses
        </span>
        <span aria-hidden="true">
          {rec.wins}–{rec.games - rec.wins}
        </span>
      </span>
      {isLowSample(rec.games) && <LowSampleTag short className="ml-1.5" />}
    </span>
  )
}

function PairHalf({
  p,
  art,
  profileHref,
  onNavigate,
  mirror,
}: {
  p: LiveParticipant
  art: LiveStatic | null
  profileHref: LivePageProps['profileHref']
  onNavigate?: Navigate | undefined
  mirror?: boolean
}) {
  const who: ReactNode = (
    <span className={cn('min-w-0', mirror && 'text-right')}>
      <Name p={p} profileHref={profileHref} onNavigate={onNavigate} />
      <RankCell p={p} />
    </span>
  )
  return (
    <div
      className={cn(
        'grid min-h-[78px] items-center gap-3 px-4 py-2.5',
        mirror ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[auto_minmax(0,1fr)_auto]',
        p.subject && 'bg-accent/8',
      )}
    >
      {mirror ? (
        <>
          <RecordCell p={p} />
          {who}
          <Kit p={p} art={art} onNavigate={onNavigate} />
        </>
      ) : (
        <>
          <Kit p={p} art={art} onNavigate={onNavigate} />
          {who}
          <RecordCell p={p} />
        </>
      )}
    </div>
  )
}

/** Phone row: kit | Riot ID over rank | record. */
function PhoneRow({
  p,
  first,
  art,
  profileHref,
  onNavigate,
}: {
  p: LiveParticipant
  first: boolean
  art: LiveStatic | null
  profileHref: LivePageProps['profileHref']
  onNavigate?: Navigate | undefined
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5',
        !first && 'seam-t',
        p.subject && 'bg-accent/8',
      )}
    >
      <Kit p={p} art={art} onNavigate={onNavigate} />
      <span className="min-w-0">
        <Name p={p} profileHref={profileHref} onNavigate={onNavigate} />
        {!p.hidden && (
          <span className={cn('block truncate text-12', p.rank ? 'text-fg-faint' : 'text-fg-sub')}>
            {rankLine(p.rank)}
          </span>
        )}
      </span>
      <span className="text-right">
        <RecordCell p={p} />
      </span>
    </div>
  )
}
