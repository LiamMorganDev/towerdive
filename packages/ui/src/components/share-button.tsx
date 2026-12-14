import { Check, Share2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '../lib/utils.ts'
import { sharePage } from '../pwa/pwa.ts'
import { Button } from './button.tsx'
import { showToast } from './toast.tsx'

/** Phone-only (hidden from md up). Shares the current page via the native Web Share sheet, or copies its link with toast feedback. */
export function ShareButton({
  title,
  text,
  url,
  className,
}: {
  title: string
  text?: string | undefined
  url?: string | undefined
  className?: string | undefined
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(t)
  }, [copied])

  const onClick = async () => {
    const result = await sharePage({ title, text, url })
    if (result === 'copied') {
      setCopied(true)
      showToast({ id: 'share-link', title: 'Link copied', meta: title })
    } else if (result === 'failed') {
      showToast({ id: 'share-link', tone: 'error', title: "Couldn't share link" })
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={() => void onClick()} className={cn('md:hidden', className)}>
      {copied ? <Check aria-hidden="true" className="text-win" /> : <Share2 aria-hidden="true" />}
      {copied ? 'Copied' : 'Share'}
    </Button>
  )
}
