import { createFileRoute } from '@tanstack/react-router'
import { SettingsView } from '@towerdive/ui/admin'

export const Route = createFileRoute('/admin/settings')({
  head: () => ({ meta: [{ title: 'Settings · Admin · towerdive' }] }),
  component: SettingsView,
})
