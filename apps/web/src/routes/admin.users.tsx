import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { type UsersQuery, UsersView } from '@towerdive/ui/admin'

const SORTS = ['active', 'name', 'links', 'favs', 'sessions'] as const
type Search = {
  q?: string | undefined
  sort?: (typeof SORTS)[number] | undefined
  dir?: 'asc' | 'desc' | undefined
  page?: number | undefined
}

export const Route = createFileRoute('/admin/users')({
  // The list's search, sort and page live in the URL so Back from a user lands on the same page of results.
  validateSearch: (s: Record<string, unknown>): Search => {
    const page = Number(s.page)
    return {
      q: typeof s.q === 'string' && s.q.trim() ? s.q.trim().slice(0, 100) : undefined,
      sort: SORTS.find((k) => k === s.sort),
      dir: s.dir === 'asc' || s.dir === 'desc' ? s.dir : undefined,
      page: Number.isInteger(page) && page > 1 && page <= 10_000 ? page : undefined,
    }
  },
  head: () => ({ meta: [{ title: 'Users · Admin · towerdive' }] }),
  component: function AdminUsers() {
    const search = Route.useSearch()
    const navigate = useNavigate()
    const query: UsersQuery = {
      ...(search.q && { q: search.q }),
      ...(search.sort && { sort: search.sort }),
      ...(search.dir && { dir: search.dir }),
      ...(search.page && { page: search.page }),
    }
    return (
      <UsersView
        query={query}
        onQuery={(n) =>
          navigate({
            to: '/admin/users',
            search: {
              q: n.q || undefined,
              sort: n.sort && n.sort !== 'joined' ? n.sort : undefined,
              dir: n.dir,
              page: n.page && n.page > 1 ? n.page : undefined,
            },
            replace: true,
          })
        }
        onNavigate={(href) => navigate({ href })}
      />
    )
  },
})
