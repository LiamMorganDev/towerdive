import type { Account, AccountRank } from '@towerdive/shared'
import { AccountLcuBadge, type useDesktopNav } from '../client/lcu-status.tsx'
import { rankName } from '../lib/format.ts'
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
 * The account trigger's avatar (approved mock 2026-12-13, decision 5 C): an accent ring with a ground gap and, on
 * desktop, the League client dot bottom-right (aria-hidden; the trigger's name says it and the rank). No rank badge
 * (removed 2026-12-14). `className` sizes it responsively (the avatar fills it).
 */
export function TriggerAvatar({
  account,
  size,
  desktop,
  className,
}: {
  account: Account
  size: number
  desktop?: ReturnType<typeof useDesktopNav> | undefined
  className?: string | undefined
}) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 rounded-full shadow-[0_0_0_2px_var(--color-ground),0_0_0_3.5px_var(--color-accent)] [&>:first-child]:size-full!',
        className,
      )}
      style={className ? undefined : { width: size, height: size }}
    >
      <AccountAvatar account={account} size={size} />
      {desktop && <AccountLcuBadge view={desktop.view} />}
    </span>
  )
}
