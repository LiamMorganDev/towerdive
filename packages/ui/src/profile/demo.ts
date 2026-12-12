import { mockMatchDetail, mockProfile, type RiotId } from '@towerdive/shared'
import { useState } from 'react'
import type { ProfilePageProps } from './profile-page.tsx'

export const demoStates = ['ready', 'loading', 'error', 'empty', 'thin', 'long'] as const
export type DemoState = (typeof demoStates)[number]

/**
 * Drives ProfilePage from synthetic fixtures until the API exists (both apps use it).
 * shortcut: Update and Retry just simulate a round-trip; replace with the RPC query when the API lands.
 */
export function useDemoProfile({
  initial,
  riotId: initialId,
  onSearch,
}: {
  initial: DemoState
  /** Shown instead of the fixture's own Riot ID (not for "long", which exists to show its own). */
  riotId?: RiotId | undefined
  onSearch?: ((id: RiotId) => void) | undefined
}): ProfilePageProps {
  const [state, setState] = useState<DemoState>(initial)
  const [updating, setUpdating] = useState(false)
  const [riotId, setRiotId] = useState<RiotId | null>(initial === 'long' ? null : (initialId ?? null))
  const roundTrip = (then: () => void) => setTimeout(then, 1200)
  const profile = state === 'loading' || state === 'error' ? null : withRiotId(mockProfile(state), riotId)
  const props: ProfilePageProps = {
    loadDetail: (m) =>
      new Promise((resolve) =>
        setTimeout(() => resolve(mockMatchDetail(m, profile?.riotId ?? { gameName: 'You', tagLine: 'EUW' })), 350),
      ),
    state:
      state === 'loading'
        ? { status: 'loading' }
        : state === 'error'
          ? {
              status: 'error',
              riotId: riotId ?? { gameName: 'Nightlane', tagLine: 'EUW' },
              message: "Riot's API didn't answer in time. Nothing is lost; try again in a minute.",
            }
          : { status: 'ready', profile: profile ?? mockProfile() },
    updating,
    onUpdate: () => {
      setUpdating(true)
      roundTrip(() => setUpdating(false))
    },
    onRetry: () => {
      setState('loading')
      roundTrip(() => setState('ready'))
    },
    onSearch:
      onSearch ??
      ((id) => {
        setRiotId(id)
        setState('ready')
      }),
  }
  return props
}

function withRiotId<T extends { riotId: RiotId }>(p: T, id: RiotId | null): T {
  return id ? { ...p, riotId: id } : p
}
