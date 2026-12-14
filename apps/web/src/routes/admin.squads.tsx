import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { type SquadsQuery, SquadsView } from '@towerdive/ui/admin'

type Search = { q?: string | undefined }

export const Route = createFileRoute('/admin/squads')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: typeof s.q === 'string' && s.q.trim() ? s.q.trim().slice(0, 100) : undefined,
  }),
  head: () => ({ meta: [{ title: 'Squads · Admin · towerdive' }] }),
  component: function AdminSquads() {
    const search = Route.useSearch()
    const navigate = useNavigate()
    const query: SquadsQuery = search.q ? { q: search.q } : {}
    return (
      <SquadsView
        query={query}
        onQuery={(n) =>
          navigate({
            to: '/admin/squads',
            search: { q: n.q || undefined },
            replace: true,
          })
        }
        onNavigate={(href) => navigate({ href })}
      />
    )
  },
})
