import type { RiotId } from '@towerdive/shared'
import { Search } from 'lucide-react'
import { useId, useState } from 'react'
import { cn } from '../lib/utils.ts'

/** Riot ID search. Parses "Name#TAG"; tells the player what's missing instead of failing silently. */
export function RiotIdSearch({
  onSearch,
  className,
}: {
  onSearch?: ((id: RiotId) => void) | undefined
  className?: string
}) {
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  return (
    <search className={cn('relative block', className)}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const value = String(new FormData(e.currentTarget).get('q') ?? '').trim()
          const [gameName = '', tagLine = ''] = value.split('#')
          if (gameName.length < 3 || tagLine.length < 3) {
            setError(gameName ? 'Add the tag, like Name#EUW' : 'Type a Riot ID, like Name#EUW')
            return
          }
          setError(null)
          onSearch?.({ gameName, tagLine })
        }}
      >
        <label htmlFor={id} className="sr-only">
          Search a Riot ID
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint"
        />
        <input
          id={id}
          name="q"
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Riot ID, e.g. Name#EUW"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={() => error && setError(null)}
          className="h-9 w-full rounded-fc bg-raised pr-3 pl-9 text-[14px] text-fg seam placeholder:text-fg-faint hover:border-seam-strong focus:border-accent focus:outline-none aria-invalid:border-loss"
        />
        {error && (
          <p
            id={`${id}-err`}
            role="alert"
            className="absolute top-full left-0 z-10 mt-1 rounded-[4px] bg-raised px-2 py-1 text-[12px] text-loss seam"
          >
            {error}
          </p>
        )}
      </form>
    </search>
  )
}
