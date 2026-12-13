import type { MergePreview, MergeSide } from '@towerdive/shared'
import { useState } from 'react'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { cn } from '../lib/utils.ts'
import { PROVIDER_NAME } from './provider-marks.tsx'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const since = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function Card({ title, lines, className }: { title: string; lines: string[]; className?: string }) {
  return (
    <div className={cn('min-w-0 rounded-fc bg-raised-2 px-3 py-2.5 text-13 seam', className)}>
      <b className="block truncate font-semibold text-fg">{title}</b>
      {lines.map((l) => (
        <span key={l} className="block text-12 text-fg-faint">
          {l}
        </span>
      ))}
    </div>
  )
}
const counts = (s: MergeSide) => `${plural(s.links, 'League account')} · ${plural(s.favourites, 'favourite')}`

/** Decision 15 C: this account ← the other one, side by side, then Merge accounts. */
export function MergeDialog({
  preview,
  onCancel,
  onMerge,
}: {
  preview: MergePreview | null
  onCancel: () => void
  onMerge: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const p = preview
  return (
    <AppDialog
      open={!!p}
      onOpenChange={(o) => !o && !busy && onCancel()}
      className="max-w-[560px]"
      title="Merge accounts?"
      description={p && `That ${PROVIDER_NAME[p.provider]} login already belongs to another towerdive account.`}
    >
      {p && (
        <>
          <div className="my-2 grid grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)] items-center gap-2 max-[479px]:grid-cols-1">
            <Card
              title="This account"
              lines={[
                `${p.current.displayName} · ${p.current.providers.map((x) => PROVIDER_NAME[x]).join(', ')}`,
                counts(p.current),
                'Look + settings kept',
              ]}
            />
            <span aria-hidden="true" className="text-center text-accent max-[479px]:rotate-90">
              ←
            </span>
            <Card
              title={p.other.displayName}
              lines={[
                `${p.other.providers.map((x) => PROVIDER_NAME[x]).join(', ')} · since ${since(p.other.createdAt)}`,
                counts(p.other),
                'Deleted after merge',
              ]}
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" className="max-md:h-11" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="max-md:h-11"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await onMerge()
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Merging' : 'Merge accounts'}
            </Button>
          </div>
        </>
      )}
    </AppDialog>
  )
}
