import { createFileRoute } from '@tanstack/react-router'
import { AuditView } from '@towerdive/ui/admin'

export const Route = createFileRoute('/admin/audit')({
  head: () => ({ meta: [{ title: 'Audit log · Admin · towerdive' }] }),
  component: AuditView,
})
