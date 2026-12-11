import { ArrowLeft } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { UniversalSearch } from './universal-search.tsx'

/**
 * The Ctrl K palette (md+: a centred 600px panel over a 72% crust scrim) and the phone full-screen search (back arrow,
 * compact box, list). One dialog, two layouts. Esc and the scrim close it; opening a row closes it too.
 */
export function SearchOverlay({
  onClose,
  initialQuery,
  onCloseAutoFocus,
}: {
  onClose: () => void
  initialQuery?: string | undefined
  onCloseAutoFocus?: ((e: Event) => void) | undefined
}) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ground/72 max-md:hidden motion-safe:animate-[fc-fade-in_150ms_ease-out]" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={onCloseAutoFocus}
          className="fixed z-50 flex flex-col bg-ground outline-none max-md:inset-0 md:top-[90px] md:left-1/2 md:max-h-[calc(100dvh-110px)] md:w-[600px] md:max-w-[calc(100%-32px)] md:-translate-x-1/2 md:rounded-fc md:bg-raised md:p-2.5 md:seam md:border-seam-strong"
        >
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <UniversalSearch
            variant="palette"
            autoFocus
            initialQuery={initialQuery}
            onDone={onClose}
            leading={
              <Dialog.Close
                aria-label="Close search"
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-fc text-fg-sub hover:bg-raised hover:text-fg md:hidden"
              >
                <ArrowLeft aria-hidden="true" className="size-5" />
              </Dialog.Close>
            }
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
