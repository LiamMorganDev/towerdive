import { ExternalLink, Eye } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/button.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { COPY } from './copy.ts'
import { EmptyBlock, PageHead } from './parts.tsx'

/** Visitors (decision 18): a slim toolbar, then the Umami share page filling the rest. `src` null = not configured. */
export function VisitorsView({ src }: { src: string | null }) {
  const [loaded, setLoaded] = useState(false)
  if (!src)
    return (
      <div className="px-4 lg:px-8 lg:pt-6">
        <PageHead title="Visitors" />
        <EmptyBlock icon={<Eye />} title="Visitors not connected" copy={COPY.visitors.empty} />
      </div>
    )
  return (
    // The shell runs this page edge to edge as a flex column; the embed takes whatever height is left.
    <div className="flex min-h-[420px] flex-1 flex-col">
      <div className="flex items-center gap-2.5 px-4 py-2 seam-b lg:px-8">
        <h1 className="flex-1 font-label text-17 font-bold">Visitors · Umami</h1>
        <span className="text-12 text-fg-faint">Website only</span>
        <Button asChild variant="outline" size="sm">
          <a href={src} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden="true" />
            Open in Umami
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
      </div>
      <div className="relative min-h-[360px] flex-1">
        {!loaded && <Skeleton className="absolute inset-0 rounded-none" />}
        <iframe
          title="Umami visitor stats"
          src={src}
          onLoad={() => setLoaded(true)}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin"
          className="absolute inset-0 size-full border-0"
        />
      </div>
    </div>
  )
}
