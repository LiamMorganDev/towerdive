import { Download, Smartphone } from 'lucide-react'
import { Button } from '../components/button.tsx'
import { cn } from '../lib/utils.ts'
import { type PwaContextValue, usePwa } from '../pwa/pwa-context.tsx'
import { useAccount } from './account-context.tsx'

/** The web's /download route redirects to the latest desktop installer (.exe). */
export const DOWNLOAD_URL = '/download'

export type DownloadAppMode = 'hidden' | 'pwa' | 'desktop-only' | 'desktop-or-pwa'

/** Resolves which CTA(s) to render: never offer a Windows .exe on phone/mobile OS; offer PWA install when available. */
export function resolveDownloadAppMode(
  surface: 'web' | 'desktop',
  pwa: Pick<PwaContextValue, 'platform' | 'canInstall'> | null,
): DownloadAppMode {
  if (surface !== 'web') return 'hidden'
  if (pwa && pwa.platform !== 'desktop') return pwa.canInstall ? 'pwa' : 'hidden'
  return pwa?.canInstall ? 'desktop-or-pwa' : 'desktop-only'
}

/**
 * Top-right app CTA on Home. Desktop web links the Windows installer; phone offers PWA install when available, else hides.
 * Below md the install button is a 44px icon. `outline` once signed in, so the search keeps first place (Home mock 2026-12-13).
 */
export function DownloadAppButton({
  className,
  variant = 'default',
}: {
  className?: string | undefined
  variant?: 'default' | 'outline' | undefined
}) {
  const { surface } = useAccount()
  const pwa = usePwa()
  const mode = resolveDownloadAppMode(surface, pwa)
  if (mode === 'hidden') return null

  const pwaButton = pwa && (mode === 'pwa' || mode === 'desktop-or-pwa') && (
    <Button
      type="button"
      size="sm"
      variant={variant}
      onClick={() => void pwa.install()}
      className={cn('max-md:size-11 max-md:px-0', mode === 'desktop-or-pwa' && 'md:hidden', className)}
    >
      <Smartphone aria-hidden="true" className="max-md:hidden" />
      <Download aria-hidden="true" className="size-[18px]! md:hidden" />
      <span className="max-md:sr-only">Install app</span>
    </Button>
  )

  if (mode === 'pwa') return pwaButton

  return (
    <>
      <Button asChild size="sm" variant={variant} className={cn('max-md:hidden', className)}>
        <a href={DOWNLOAD_URL} title="Windows installer">
          <Download aria-hidden="true" />
          Download app
        </a>
      </Button>
      {pwaButton}
    </>
  )
}
