import type { Account, AccountRef, RiotId } from '@towerdive/shared'
import { ChevronDown, LogIn, Menu, Settings, Star, User } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { Button } from '../components/button.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { cn } from '../lib/utils.ts'
import { RiotIdSearch } from './search.tsx'

/** Site sections (docs/SPEC.md "Site structure"). Only profiles exist yet; the rest say so. */
const SECTIONS = [
  { id: 'champions', label: 'Champions' },
  { id: 'tiers', label: 'Tier list' },
  { id: 'live', label: 'Live game' },
] as const

const menuContent = 'z-50 min-w-60 rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'
const menuItem =
  'flex cursor-pointer items-center gap-3 rounded-[4px] px-3 py-2 text-fg outline-none data-[disabled]:cursor-default data-[disabled]:text-fg-faint data-[highlighted]:bg-seam [&_svg]:size-4 [&_svg]:text-fg-faint'
const menuLabel = 'px-3 pt-2 pb-1 label-caps text-[11px] text-fg-faint'

function Wordmark() {
  return (
    <span className="font-label text-[22px] leading-none font-bold text-accent">
      td<span className="sr-only"> towerdive</span>
    </span>
  )
}

/** Global navbar: always on top of every page. Sections, Riot ID search, account. */
export function TopNav({
  account,
  onOpenProfile,
}: {
  account?: Account | null | undefined
  onOpenProfile?: ((id: RiotId) => void) | undefined
}) {
  return (
    <header className="sticky top-0 z-20 bg-ground seam-b">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 md:gap-6 md:px-10">
        <Wordmark />
        <nav aria-label="Sections" className="flex gap-1 max-lg:hidden">
          {SECTIONS.map((s) => (
            <span
              key={s.id}
              className="flex cursor-default items-center gap-1.5 px-3 py-2 label-caps text-[13px] text-fg-faint"
            >
              {s.label}
              <span className="rounded-[3px] bg-seam px-1 text-[10px] leading-[15px] text-fg-sub">Soon</span>
            </span>
          ))}
        </nav>
        <RiotIdSearch onSearch={onOpenProfile} className="min-w-0 flex-1 lg:ml-auto lg:max-w-sm" />
        <AccountMenu account={account} onOpenProfile={onOpenProfile} />
        <SectionsMenu />
      </div>
    </header>
  )
}

function AccountMenu({
  account,
  onOpenProfile,
}: {
  account?: Account | null | undefined
  onOpenProfile?: ((id: RiotId) => void) | undefined
}) {
  if (!account) {
    return (
      <Button variant="outline" size="sm" disabled title="Sign-in is coming soon">
        <LogIn aria-hidden="true" />
        <span className="max-sm:sr-only">Sign in</span>
      </Button>
    )
  }
  const open = (ref: AccountRef) => onOpenProfile?.(ref.riotId)
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`Account: ${account.displayName}`}
        className="flex h-10 items-center gap-2 rounded-fc pr-2 pl-1 text-fg-sub hover:bg-raised data-[state=open]:bg-raised"
      >
        {account.linked ? (
          <ProfileIcon iconId={account.linked.profileIconId} size={30} className="rounded-full!" />
        ) : (
          <User className="size-5" aria-hidden="true" />
        )}
        <span className="max-w-32 truncate text-[13px] max-md:hidden">{account.displayName}</span>
        <ChevronDown className="size-4 max-md:hidden" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
          {account.linked && (
            <DropdownMenu.Item className={menuItem} onSelect={() => account.linked && open(account.linked)}>
              <ProfileIcon iconId={account.linked.profileIconId} size={24} className="rounded-full!" />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">My profile</span>
                <span className="block truncate text-[12px] text-fg-faint">
                  {account.linked.riotId.gameName}#{account.linked.riotId.tagLine}
                </span>
              </span>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Label className={menuLabel}>Favourites</DropdownMenu.Label>
          {account.favourites.length === 0 ? (
            <p className="px-3 pb-2 text-[12px] text-fg-faint">Star a profile to pin it here.</p>
          ) : (
            account.favourites.map((f) => (
              <DropdownMenu.Item
                key={`${f.riotId.gameName}#${f.riotId.tagLine}`}
                className={menuItem}
                onSelect={() => open(f)}
              >
                <ProfileIcon iconId={f.profileIconId} size={24} className="rounded-full!" />
                <span className="truncate text-[13px]">
                  {f.riotId.gameName}
                  <span className="text-fg-faint">#{f.riotId.tagLine}</span>
                </span>
              </DropdownMenu.Item>
            ))
          )}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Item disabled className={menuItem}>
            <Settings aria-hidden="true" />
            Settings
            <span className="ml-auto label-caps text-[10px]">Soon</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** Below lg the section links fold into a menu. */
function SectionsMenu() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label="Sections"
        className="grid size-10 shrink-0 place-items-center rounded-fc text-fg-sub hover:bg-raised data-[state=open]:bg-raised lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
          {SECTIONS.map((s) => (
            <DropdownMenu.Item key={s.id} disabled className={menuItem}>
              {s.label}
              <span className="ml-auto label-caps text-[10px]">Soon</span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function FavouriteButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <Button variant="outline" size="sm" aria-pressed={on} onClick={onToggle}>
      <Star aria-hidden="true" className={cn(on && 'fill-warn text-warn')} />
      {on ? 'Favourited' : 'Favourite'}
    </Button>
  )
}
