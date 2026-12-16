import { createFileRoute } from '@tanstack/react-router'
import { SentryView } from '@towerdive/ui/admin'

export const Route = createFileRoute('/admin/sentry')({
  head: () => ({ meta: [{ title: 'Sentry · Admin · towerdive' }] }),
  component: () => <SentryView />,
})
