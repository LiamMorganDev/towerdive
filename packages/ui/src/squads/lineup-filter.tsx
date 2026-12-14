import type { SquadFilters, SquadMember } from '@towerdive/shared'
import { Check, ChevronDown } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { PlayerIcon } from '../account/avatar.tsx'
import { cn } from '../lib/utils.ts'

export function LineupFilter({
  members,
  filters,
  onChange,
}: {
  members: readonly SquadMember[]
  filters: SquadFilters
  onChange: (next: Partial<SquadFilters>) => void
}) {
  const selectedSlugs = new Set(filters.with)
  const selectedMembers = members.filter((m) => selectedSlugs.has(m.slug) || selectedSlugs.has(m.riotIdKey))

  const summary = (() => {
    if (selectedMembers.length > 0) {
      const base =
        selectedMembers.length <= 2
          ? selectedMembers.map((m) => m.gameName).join(' + ')
          : `${selectedMembers.length} selected`
      return filters.exact ? `${base} (exact)` : base
    }
    if (filters.min && filters.min > 2) {
      return filters.min >= members.length ? `All ${members.length}` : `${filters.min}+ members`
    }
    return '2+ members'
  })()

  const active = selectedMembers.length > 0 || (filters.min != null && filters.min > 2)
  const presets: { min: number | undefined; label: string }[] = [{ min: undefined, label: '2+' }]
  for (let n = 3; n < members.length && n <= 5; n++) {
    presets.push({ min: n, label: `${n}+` })
  }
  if (members.length > 2) {
    presets.push({ min: members.length, label: `All ${members.length}` })
  }

  const toggleMember = (slug: string) => {
    const next = new Set(filters.with)
    if (next.has(slug)) next.delete(slug)
    else next.add(slug)
    const arr = [...next]
    onChange({
      with: arr,
      min: undefined,
      exact: arr.length >= 2 ? filters.exact : false,
    })
  }

  const canExact = selectedMembers.length >= 2

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-fc bg-raised px-2.5 text-13 whitespace-nowrap seam transition-colors duration-150 hover:border-seam-strong',
            active && 'border-accent/60',
          )}
        >
          <span className="text-fg-faint">Lineup</span>
          <span className="max-w-[180px] truncate text-fg">{summary}</span>
          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-fg-faint" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="z-50 w-64 rounded-fc bg-raised p-1.5 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          <div className="px-2 pt-1 pb-1.5 label-caps text-11 text-fg-faint">Squad size</div>
          <div className="flex flex-wrap gap-1 px-1.5 pb-2">
            {presets.map((p) => {
              const isOn = selectedMembers.length === 0 && (filters.min ?? undefined) === p.min
              return (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={isOn}
                  onClick={() => onChange({ with: [], exact: false, min: p.min })}
                  className={cn(
                    'h-7 cursor-pointer rounded-[4px] px-2 label-caps text-11 transition-colors duration-150',
                    isOn ? 'bg-seam text-fg' : 'bg-raised-2 text-fg-sub hover:bg-seam/60 hover:text-fg',
                  )}
                >
                  {p.label}
                </button>
              )
            })}
          </div>

          <DropdownMenu.Separator className="my-1 seam-t" />
          <div className="px-2 pt-1 pb-1 label-caps text-11 text-fg-faint">Must include</div>
          <div className="max-h-56 overflow-y-auto">
            {members.map((m) => {
              const checked = selectedSlugs.has(m.slug) || selectedSlugs.has(m.riotIdKey)
              return (
                <DropdownMenu.CheckboxItem
                  key={m.riotIdKey}
                  checked={checked}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={() => toggleMember(m.slug)}
                  className="flex cursor-pointer items-center gap-2 rounded-[4px] px-2 py-1.5 text-13 text-fg outline-none data-[highlighted]:bg-seam"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'grid size-4 shrink-0 place-items-center rounded-[3px] seam',
                      checked ? 'border-accent bg-accent text-accent-ink' : 'bg-ground',
                    )}
                  >
                    {checked && <Check className="size-3 stroke-[3]" />}
                  </span>
                  <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={20} />
                  <span className="min-w-0 flex-1 truncate font-medium">{m.gameName}</span>
                </DropdownMenu.CheckboxItem>
              )
            })}
          </div>

          <DropdownMenu.Separator className="my-1 seam-t" />
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <div className={cn('text-13 font-medium', canExact ? 'text-fg' : 'text-fg-faint')}>Exactly</div>
              <div className="text-11 text-fg-faint">Only these members</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={filters.exact}
              aria-label="Exactly these members"
              disabled={!canExact}
              onClick={() => onChange({ exact: !filters.exact })}
              className={cn(
                'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45',
                filters.exact ? 'bg-accent' : 'bg-seam',
              )}
            >
              <span
                className={cn(
                  'block size-3.5 rounded-full bg-ground transition-transform duration-150',
                  filters.exact ? 'translate-x-[18px]' : 'translate-x-[3px]',
                )}
              />
            </button>
          </div>

          {active && (
            <>
              <DropdownMenu.Separator className="my-1 seam-t" />
              <DropdownMenu.Item
                onSelect={() => onChange({ with: [], exact: false, min: undefined })}
                className="flex cursor-pointer items-center justify-center rounded-[4px] px-2 py-1.5 text-12 font-medium text-accent outline-none data-[highlighted]:bg-seam"
              >
                Reset lineup filter
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
