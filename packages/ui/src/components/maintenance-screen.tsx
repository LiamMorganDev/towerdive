import { RotateCcw, Wrench } from 'lucide-react'
import { TopNav } from '../profile/nav.tsx'
import { StatsFooter } from '../stats/page-shell.tsx'
import type { Navigate } from '../tiers/parts.tsx'
import { Button } from './button.tsx'
import { CenteredMessage } from './centered-message.tsx'
import { SiteConfigProvider } from './site-banner.tsx'

/** Shown to everyone but admins while maintenance mode is on: the error screen's layout (navbar, centred message, disclaimer footer). */
export function MaintenanceScreen({
  message,
  onRetry,
  onNavigate,
}: {
  message: string
  /** Re-reads the site config (a page reload on the web, the next poll on desktop). */
  onRetry: () => void
  onNavigate?: Navigate | undefined
}) {
  return (
    // No config in here: the navbar's banner strip stays off on this screen.
    <SiteConfigProvider config={null}>
      <div className="min-h-dvh">
        <TopNav onNavigate={onNavigate} />
        <main className="mx-auto max-w-[1440px] px-4 pt-10 pb-6 md:px-10 md:pt-[72px] md:pb-10">
          <CenteredMessage
            role="status"
            className="fc-stagger mx-auto max-w-[480px]"
            size="lg"
            heading="h1"
            title="Down for maintenance"
            body={message || 'towerdive is being worked on. Check back in a few minutes.'}
            mark={<Wrench aria-hidden="true" className="mx-auto mb-3.5 size-10 text-accent" />}
          >
            <div className="flex flex-wrap justify-center gap-2 max-sm:flex-col max-sm:items-stretch">
              <Button variant="outline" onClick={onRetry} className="max-sm:h-11">
                <RotateCcw aria-hidden="true" />
                Try again
              </Button>
            </div>
          </CenteredMessage>
        </main>
        <div className="mt-10">
          <StatsFooter />
        </div>
      </div>
    </SiteConfigProvider>
  )
}
