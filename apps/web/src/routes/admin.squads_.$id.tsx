import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { SquadDetailView } from '@towerdive/ui/admin'

// `squads_` keeps this a sibling of the list (not nested in it): both render inside the /admin layout.
export const Route = createFileRoute('/admin/squads_/$id')({
  head: () => ({ meta: [{ title: 'Squad · Admin · towerdive' }] }),
  component: function AdminSquad() {
    const { id } = Route.useParams()
    const navigate = useNavigate()
    return <SquadDetailView key={id} id={id} onNavigate={(href) => navigate({ href })} />
  },
})
