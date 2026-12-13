import { createFileRoute } from '@tanstack/react-router'
import { SystemView } from '@towerdive/ui/admin'

export const Route = createFileRoute('/admin/system')({
  head: () => ({ meta: [{ title: 'System · Admin · towerdive' }] }),
  component: SystemView,
})
