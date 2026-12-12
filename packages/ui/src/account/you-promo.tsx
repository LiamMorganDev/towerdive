import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { APP_URL, signInUnavailable, useAccount } from './account-context.tsx'

/**
 * Decision 15 D: shown where your own record would be (tier list You column, vs page) while there's no "me".
 * Signed out → Sign in; signed in without a linked League account → get the app (web) / open League (desktop).
 */
export function YouPromo({ className }: { className?: string | undefined }) {
  const { state, account, openSignIn, surface, openLeague } = useAccount()
  const msg = account
    ? 'Your record shows once the towerdive app links your League account. Sign in on the app with League open.'
    : 'Sign in and link your League account through the towerdive app to see your own record here.'
  return (
    <Panel title="Your record, next to every champion" aside="You column" className={className}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <p className="min-w-[200px] flex-1 text-13 text-fg-sub">
          See your win rate and games on each champion this season, ▲/▼ against its average. {msg}
        </p>
        {!account ? (
          <Button size="lg" disabled={signInUnavailable(state)} onClick={() => openSignIn()}>
            Sign in
          </Button>
        ) : surface === 'desktop' ? (
          <Button size="lg" onClick={() => openLeague?.()}>
            Open League
          </Button>
        ) : (
          <Button size="lg" asChild>
            <a href={APP_URL} target="_blank" rel="noreferrer">
              Get the towerdive app
            </a>
          </Button>
        )}
      </div>
    </Panel>
  )
}
