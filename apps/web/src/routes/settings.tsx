import { createFileRoute } from '@tanstack/react-router'
import { SettingsPage, useSettingsSections } from '@towerdive/ui'
import { useEntityNav } from './-entity-nav.ts'

export const Route = createFileRoute('/settings')({
  head: () => ({ meta: [{ title: 'Settings · towerdive' }] }),
  component: function SettingsRoute() {
    return <SettingsPage sections={useSettingsSections()} {...useEntityNav()} />
  },
})
