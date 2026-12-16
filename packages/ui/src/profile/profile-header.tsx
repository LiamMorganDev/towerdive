import { DEFAULT_TEXTURE_STRENGTH, type Profile, type ProfileOwner, type Summary } from '@towerdive/shared'
import { DatabaseZap, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '../components/button.tsx'
import { IconLink } from '../components/icon-link.tsx'
import { ChampionIcon, MotifLayer, ProfileIcon, SPLASH_FOCUS_Y, SplashBand } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ago, platformLabel, roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { isThemeId } from '../themes/registry.ts'
import { AppLink, champHref } from '../tiers/parts.tsx'
import { type ChampionView, championRows } from './champion-stats.ts'
import { AltsMenu, championName, EditLookChip, FavStack, MemberBadge, ThemeChip, useChampions } from './look.tsx'
import { FavouriteButton } from './nav.tsx'

const shell = 'flex gap-4 px-4 py-5 seam-b md:gap-6 md:px-10 md:py-8'
// Region themes paint the header backdrop with their gradient (styles.css --fc-header-ground); the motif is its own
// layer at the owner's texture strength, faded at the edges (SplashBand / MotifLayer).
const shellStyle = { backgroundImage: 'var(--fc-header-ground)', backgroundSize: 'cover' }

export function ProfileHeader({
  profile,
  onUpdate,
  updating,
  onFullRefresh,
  favourite,
  live,
  owner,
  themeChip,
  editLook,
}: {
  profile: Profile
  /** The towerdive owner's look (decisions 1-5): splash, badge, bio, favourites, alts. null/undefined = stock header. */
  owner?: ProfileOwner | null | undefined
  /** Visitors seeing the profile's theme get the info chip (decision 6). */
  themeChip?: boolean | undefined
  /** The page's owner: the "Edit look" chip (decision 8), with a dot until the first save (decision 9). */
  editLook?: { onClick: () => void; dot: boolean } | undefined
  onUpdate?: (() => void) | undefined
  updating?: boolean | undefined
  /** Admins only: renew + 100 games + every game re-fetched. Undefined = not shown. */
  onFullRefresh?: (() => void) | undefined
  /** The star (decision 7): shown signed in or out; signed out it opens the named sign-in dialog. */
  favourite?: { on: boolean; onToggle: () => void } | undefined
  /** Live game button (`InGameButton`); while the player is in a game it's the primary action and Update steps down. */
  live?: { node: ReactNode; inGame: boolean } | undefined
}) {
  // The header art: the owner's chosen splash, else the player's most-played champion.
  const top = championRows(profile.championPool, 'ALL', 'ALL').reduce<ChampionView | undefined>(
    (a, c) => (!a || c.games > a.games ? c : a),
    undefined,
  )
  const champions = useChampions()
  const splash: ProfileOwner['splash'] = owner?.splash ?? (top ? { championId: top.championId, skinNum: 0 } : null)
  const favIds = owner?.favChampions ?? []
  const motif = (owner?.textureStrength ?? DEFAULT_TEXTURE_STRENGTH) / 100
  // Phone: the theme chip sits above the name instead of over it.
  const chip = themeChip && isThemeId(owner?.theme ?? null)
  return (
    <section
      aria-label="Player"
      data-enter=""
      data-splash-header=""
      className={cn(shell, 'relative isolate', editLook && 'max-md:pb-14', chip && 'max-md:pt-11')}
      style={shellStyle}
    >
      {splash ? (
        <SplashBand
          championId={splash.championId}
          skinNum={splash.skinNum}
          position={`50% ${splash.focusY ?? SPLASH_FOCUS_Y}%`}
          motif={motif}
        />
      ) : (
        <MotifLayer strength={motif} />
      )}
      {themeChip && owner && <ThemeChip theme={owner.theme} />}
      {editLook && <EditLookChip {...editLook} />}
      <div className="relative shrink-0 self-start">
        <ProfileIcon iconId={profile.profileIconId} className="size-16! md:size-22!" />
        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-[3px] bg-ground px-1.5 py-0.5 text-11 leading-none font-semibold seam">
          {profile.level}
        </span>
      </div>
      <div className={cn('flex min-w-0 flex-1 flex-col gap-3', chip && 'md:pr-44')}>
        <div className="min-w-0">
          <h1 className="font-label text-30 leading-[0.95] font-bold [overflow-wrap:anywhere] md:text-40">
            {profile.riotId.gameName}
            <span className="font-semibold text-fg-faint"> #{profile.riotId.tagLine}</span>
            {owner && <MemberBadge />}
          </h1>
          <p className="mt-1.5 text-13 text-pretty text-fg-sub">
            {platformLabel[profile.platform]}
            {' · '}
            <SummaryLine summary={profile.summary} />
            {profile.synthetic && <span className="text-fg-faint"> · Synthetic demo data</span>}
          </p>
        </div>
        {owner?.bio && <p className="max-w-[60ch] text-14 text-fg-sub [overflow-wrap:anywhere]">{owner.bio}</p>}
        <FavStack ids={favIds} names={favIds.map((id) => championName(champions, id))} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant={live?.inGame ? 'outline' : 'default'}
            onClick={onUpdate}
            disabled={!onUpdate || updating}
          >
            <RefreshCw className={cn(updating && 'animate-spin')} aria-hidden="true" />
            {updating ? 'Refreshing' : 'Refresh'}
          </Button>
          {onFullRefresh && (
            <Button size="sm" variant="ghost" onClick={onFullRefresh} disabled={updating}>
              <DatabaseZap aria-hidden="true" />
              Full refresh
            </Button>
          )}
          {live?.node}
          {favourite && <FavouriteButton on={favourite.on} onToggle={favourite.onToggle} />}
          {owner && <AltsMenu alts={owner.alts} />}
          <span className="text-12 text-fg-faint" aria-live="polite">
            Updated {ago(profile.refreshedAt, profile.asOf)}
          </span>
        </div>
      </div>
    </section>
  )
}

const Key = ({ children }: { children: ReactNode }) => <b className="font-semibold text-fg">{children}</b>

/** The header's factual summary (SPEC §3.1), from `profile.summary`'s parts. Key facts in fg; the streak carries win/loss colour with a shape. Each clause stays whole: the line only breaks between clauses. */
function SummaryLine({ summary }: { summary: Summary }) {
  if (!summary) return <span className="text-fg-faint">No games stored yet</span>
  const thin = summary.parts[0]?.kind === 'role' && summary.parts[0].style === 'thin'
  return (
    <span className={cn(thin && 'text-fg-faint')}>
      {summary.parts.map((p, i) => {
        const sep = i === 0 ? '' : p.kind === 'streak' && p.result === 'WIN' ? ' ' : ', '
        if (p.kind === 'role') {
          const [a, b] = p.roles.map((r) => roleLabel[r])
          return (
            <span key={p.kind} className="whitespace-nowrap">
              {p.style === 'only' && (
                <>
                  <Key>{a}</Key> or nothing
                </>
              )}
              {p.style === 'main' && <Key>{a} main</Key>}
              {p.style === 'fluid' && <Key>Role fluid</Key>}
              {p.style === 'mostly' && (
                <>
                  Mostly <Key>{a}</Key>
                </>
              )}
              {p.style === 'flex' && (
                <>
                  Flex: <Key>{`${a} & ${b}`}</Key>
                </>
              )}
              {p.style === 'thin' && (
                <>
                  <Key>{a}</Key> in {p.games} of {p.of} recent games
                </>
              )}
            </span>
          )
        }
        if (p.kind === 'streak') {
          const win = p.result === 'WIN'
          return (
            <span key={p.kind}>
              {sep}
              <span className={cn('whitespace-nowrap', win ? 'text-win' : 'text-loss')}>
                <svg viewBox="0 0 10 10" aria-hidden="true" className="mr-[3px] inline size-[9px] align-[1px]">
                  <path d={win ? 'M5 1 9.5 9h-9z' : 'M5 9 .5 1h9z'} fill="currentColor" />
                </svg>
                {win ? (
                  <>
                    on a <b className="font-semibold">{p.length}-win streak</b>
                  </>
                ) : (
                  <>
                    <b className="font-semibold">{p.length} losses</b> in a row
                  </>
                )}
              </span>
            </span>
          )
        }
        if (p.kind === 'pool')
          return (
            <span key={p.kind}>
              {sep}
              <span className="whitespace-nowrap">
                <Key>{p.champions}-champion</Key> pool
              </span>
            </span>
          )
        const champs = [
          <Champ key={p.championId} id={p.championId} name={p.championName} />,
          p.partner && <Champ key={p.partner.championId} id={p.partner.championId} name={p.partner.championName} />,
        ]
        return (
          <span key={p.kind}>
            {sep}
            <span className="whitespace-nowrap">
              {p.style === 'otp' && (
                <>
                  {champs[0]} <Key>OTP</Key>
                </>
              )}
              {p.style === 'duo' && (
                <>
                  {champs[0]} & {champs[1]} <Key>two-trick</Key>
                </>
              )}
              {p.style === 'new' && <>picked up {champs[0]} this patch</>}
              {p.style === 'best' && <>best on {champs[0]}</>}
            </span>
          </span>
        )
      })}
    </span>
  )
}

/** Champion icon + linked name inside a summary clause. */
function Champ({ id, name }: { id: string; name: string }) {
  return (
    <>
      <IconLink href={champHref(id)} name={name} size={18} tabIndex={-1} className="mr-1 align-[-4px]">
        <ChampionIcon championId={id} name={name} size={18} className="rounded-[3px]" />
      </IconLink>
      <AppLink href={champHref(id)} className="font-semibold text-fg hover:underline">
        {name}
      </AppLink>
    </>
  )
}

export function ProfileHeaderSkeleton() {
  return (
    <section aria-label="Player" aria-busy="true" className={shell} style={shellStyle}>
      <Skeleton className="size-16 shrink-0 rounded-fc md:size-22" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <Skeleton className="h-[29px] w-48 md:h-[38px] md:w-72" />
          <Skeleton className="mt-2.5 h-3 w-56 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Skeleton className="h-8 w-[100px] rounded-fc" />
          <Skeleton className="h-8 w-24 rounded-fc" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
    </section>
  )
}

export function ProfileHeaderBlank({ name, tag }: { name?: string | undefined; tag?: string | undefined }) {
  return (
    <section aria-label="Player" className={shell} style={shellStyle}>
      <span className="size-16 shrink-0 rounded-fc bg-raised seam md:size-22" />
      {name && (
        <h1 className="min-w-0 self-center font-label text-30 leading-[0.95] font-bold [overflow-wrap:anywhere] md:text-40">
          {name}
          <span className="font-semibold text-fg-faint"> #{tag}</span>
        </h1>
      )}
    </section>
  )
}
