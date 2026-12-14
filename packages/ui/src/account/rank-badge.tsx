import type { Account, AccountRank } from '@towerdive/shared'
import { AccountLcuBadge, type useDesktopNav } from '../client/lcu-status.tsx'
import { rankName, rankShort } from '../lib/format.ts'
import { useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { AccountAvatar } from './avatar.tsx'

/**
 * The rank the account trigger shows: the linked account that is "me" (on desktop the League client's account when
 * it's linked), else the primary link's. null = unranked or nothing linked (no badge).
 */
export function useMyRank(account: Account): AccountRank | null {
  const me = useMyAccount()
  const mine = me?.puuid ? account.linked.find((l) => l.puuid === me.puuid) : undefined
  return (mine ? mine.rank : account.primary?.rank) ?? null
}

/** "Account: Nightlane, Emerald II" (+ the League client phase on desktop, read out by the caller). */
export const accountName = (account: Account, rank: AccountRank | null) =>
  `Account: ${account.displayName}${rank ? `, ${rankName(rank)}` : ''}`

/**
 * The account trigger's avatar (approved mock 2026-12-13, decision 5 C): an accent ring with a ground gap, the rank
 * badge ("E2") bottom-left and, on desktop, the League client dot bottom-right. Badge and dot are aria-hidden; the
 * trigger's name says both. `className` sizes it responsively (the avatar fills it).
 */
export function TriggerAvatar({
  account,
  rank,
  size,
  desktop,
  className,
}: {
  account: Account
  rank: AccountRank | null
  size: number
  desktop?: ReturnType<typeof useDesktopNav> | undefined
  className?: string | undefined
}) {
  const short = rankShort(rank)
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 rounded-full shadow-[0_0_0_2px_var(--color-ground),0_0_0_3.5px_var(--color-accent)] [&>:first-child]:size-full!',
        className,
      )}
      style={className ? undefined : { width: size, height: size }}
    >
      <AccountAvatar account={account} size={size} />
      {short && (
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -left-1.5 rounded-full border-(length:--seam) border-accent bg-ground px-[3px] py-[2px] font-label text-[9px] leading-none font-bold text-accent"
        >
          {short}
        </span>
      )}
      {desktop && <AccountLcuBadge view={desktop.view} />}
    </span>
  )
}
