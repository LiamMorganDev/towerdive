import { type DemoState, demoStates, ProfilePage, useDemoProfile } from '@facecheck/ui'

// ?state= previews the profile's states on synthetic data (loading, error, empty, thin, long).
const param = new URLSearchParams(window.location.search).get('state')
const initial: DemoState = demoStates.find((s) => s === param) ?? 'ready'

/** Desktop home: the player's own profile. Synthetic until the LCU link and API exist. */
export function App() {
  return <ProfilePage {...useDemoProfile({ initial })} />
}
