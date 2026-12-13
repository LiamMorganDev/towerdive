import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { UserDetailView } from '@towerdive/ui/admin'

// `users_` keeps this a sibling of the list (not nested in it): both render inside the /admin layout.
export const Route = createFileRoute('/admin/users_/$id')({
  head: () => ({ meta: [{ title: 'User · Admin · towerdive' }] }),
  component: function AdminUser() {
    const { id } = Route.useParams()
    const navigate = useNavigate()
    return <UserDetailView key={id} id={id} onNavigate={(href) => navigate({ href })} />
  },
})
