import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { OverviewView } from '@towerdive/ui/admin'

export const Route = createFileRoute('/admin/')({
  head: () => ({ meta: [{ title: 'Overview · Admin · towerdive' }] }),
  component: function AdminOverview() {
    const navigate = useNavigate()
    return <OverviewView onNavigate={(href) => navigate({ href })} />
  },
})
