import { createFileRoute } from '@tanstack/react-router'
import { ReleasesView } from '@towerdive/ui/admin'

export const Route = createFileRoute('/admin/releases')({
  head: () => ({ meta: [{ title: 'Releases · Admin · towerdive' }] }),
  component: ReleasesView,
})
