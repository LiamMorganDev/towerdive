import type { MySquads, SquadSummary } from '@towerdive/shared'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { createContext, use } from 'react'
import { signInUnavailable, useAccount } from '../account/account-context.tsx'
import { PlayerIcon } from '../account/avatar.tsx'
import { Button } from '../components/button.tsx'
import { cn } from '../lib/utils.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'

export type NavSquadsData = {
  squads: MySquads | null
  refresh?: (() => void) | undefined
}

export const NavSquadsContext = createContext<NavSquadsData>({ squads: null })
export const useNavSquads = () => use(NavSquadsContext)

const menuContent = 'z-50 w-[260px] rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'
const menuRow =
  'flex cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-13 text-fg outline-none data-[highlighted]:bg-seam'

function SquadMiniStack({ icons, name }: { icons: readonly (number | null)[]; name: string }) {
  const shown = icons.slice(0, 3).map((iconId, n) => ({ id: `${name}-${n}-${iconId ?? 'x'}`, iconId, offset: n > 0 }))
  if (shown.length === 0) {
    return <PlayerIcon iconId={null} name={name} size={22} />
  }
  return (
    <span className="flex shrink-0 items-center" aria-hidden="true">
      {shown.map((item) => (
        <span key={item.id} className={cn('inline-flex rounded-full ring-2 ring-raised', item.offset && '-ml-1.5')}>
          <PlayerIcon iconId={item.iconId} name={name} size={22} />
        </span>
      ))}
    </span>
  )
}

/** Navbar "Squads ▾" dropdown (Decision 22). Keeps accessible focus ring on the trigger. */
export function NavSquadsDropdown({ active, onNavigate }: { active: boolean; onNavigate?: Navigate | undefined }) {
  const { state, account, openSignIn } = useAccount()
  const { squads } = useNavSquads()
  const list: SquadSummary[] = squads ? [...squads.owned, ...squads.memberOf].slice(0, 5) : []
  const noSignIn = signInUnavailable(state)

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        className={cn(
          'group flex cursor-pointer items-center gap-1.5 border-b-2 px-3 pt-2 pb-1.5 whitespace-nowrap label-caps text-13 transition-colors duration-150 hover:text-fg focus-visible:text-fg data-[state=open]:text-fg',
          active ? 'border-accent text-fg' : 'border-transparent text-fg-faint',
        )}
      >
        Squads
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 transition-transform duration-150 group-data-[state=open]:rotate-180"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={menuContent}>
          {account && list.length > 0 ? (
            <>
              <div className="px-2.5 pt-1.5 pb-1 label-caps text-11 text-fg-faint">Your squads</div>
              {list.map((s) => (
                <DropdownMenu.Item key={s.id} asChild className={menuRow}>
                  <AppLink href={`/squad/${encodeURIComponent(s.slug)}`} onNavigate={onNavigate}>
                    <SquadMiniStack icons={s.memberIcons} name={s.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-fg">{s.name}</span>
                      <span className="block text-12 text-fg-faint">
                        {s.memberCount} members
                        {s.winRate != null ? ` · ${Math.round(s.winRate)}%` : ''}
                      </span>
                    </span>
                  </AppLink>
                </DropdownMenu.Item>
              ))}
              <DropdownMenu.Separator className="my-1 seam-t" />
              <DropdownMenu.Item asChild className={cn(menuRow, 'justify-between font-medium text-accent')}>
                <AppLink href="/squads" onNavigate={onNavigate}>
                  <span>All squads</span>
                  <ChevronRight aria-hidden="true" className="size-4" />
                </AppLink>
              </DropdownMenu.Item>
            </>
          ) : account ? (
            <>
              <div className="p-2.5">
                <div className="font-label text-17 leading-tight font-bold text-fg">Squads</div>
                <p className="mt-1 mb-2.5 text-13 text-fg-sub">
                  Group your duo or five-stack and see how you do together.
                </p>
                <DropdownMenu.Item asChild>
                  <Button asChild size="sm" className="w-full justify-center">
                    <AppLink href="/squads?new=1" onNavigate={onNavigate}>
                      <Plus aria-hidden="true" />
                      New squad
                    </AppLink>
                  </Button>
                </DropdownMenu.Item>
              </div>
              <DropdownMenu.Separator className="my-1 seam-t" />
              <DropdownMenu.Item asChild className={cn(menuRow, 'justify-between font-medium text-accent')}>
                <AppLink href="/squads" onNavigate={onNavigate}>
                  <span>All squads</span>
                  <ChevronRight aria-hidden="true" className="size-4" />
                </AppLink>
              </DropdownMenu.Item>
            </>
          ) : (
            <>
              <div className="p-2.5">
                <div className="font-label text-17 leading-tight font-bold text-fg">Squads</div>
                <p className="mt-1 mb-2.5 text-13 text-fg-sub">
                  Group your duo or five-stack and see how you do together.
                </p>
                <DropdownMenu.Item asChild disabled={noSignIn} onSelect={() => !noSignIn && openSignIn()}>
                  <Button size="sm" disabled={noSignIn} className="w-full justify-center">
                    Sign in to make a squad
                  </Button>
                </DropdownMenu.Item>
              </div>
              <DropdownMenu.Separator className="my-1 seam-t" />
              <DropdownMenu.Item asChild className={cn(menuRow, 'justify-between font-medium text-accent')}>
                <AppLink href="/squads" onNavigate={onNavigate}>
                  <span>See an example</span>
                  <ChevronRight aria-hidden="true" className="size-4" />
                </AppLink>
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
