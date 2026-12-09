import { createFileRoute, redirect } from '@tanstack/react-router'

// shortcut: no landing page yet; the synthetic demo profile is the home until search/landing exist.
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: '/profile/$platform/$riotId', params: { platform: 'euw', riotId: 'Nightlane-EUW' } })
  },
})
