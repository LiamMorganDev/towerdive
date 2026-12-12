import { Download } from 'lucide-react'
import { Button } from '../components/button.tsx'
import { cn } from '../lib/utils.ts'
import { useAccount } from './account-context.tsx'

/** The web's /download route redirects to the latest desktop installer (.exe). */
export const DOWNLOAD_URL = '/download'

/** "Download app" CTA for the navbar and home. Web only: inside the desktop app it renders nothing. */
export function DownloadAppButton({ className }: { className?: string | undefined }) {
  const { surface } = useAccount()
  if (surface !== 'web') return null
  return (
    <Button asChild size="sm" className={cn('max-md:h-11', className)}>
      <a href={DOWNLOAD_URL} title="Windows installer">
        <Download aria-hidden="true" />
        Download app
      </a>
    </Button>
  )
}
