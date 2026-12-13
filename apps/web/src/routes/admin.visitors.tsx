import { createFileRoute } from '@tanstack/react-router'
import { VisitorsView } from '@towerdive/ui/admin'
import { getAdminVisitors } from '../server/admin.ts'

export const Route = createFileRoute('/admin/visitors')({
  loader: () => getAdminVisitors(),
  head: () => ({ meta: [{ title: 'Visitors · Admin · towerdive' }] }),
  component: function AdminVisitors() {
    return <VisitorsView src={Route.useLoaderData()} />
  },
})
