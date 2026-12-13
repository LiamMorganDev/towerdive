// Decision 10 B: the Customise drawer, 400px on the right under the navbar (phone: a bottom sheet, ~72% tall). The
// page and header stay visible behind it and preview the draft live.
import type { LinkedAccount } from '@towerdive/shared'
import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useState } from 'react'
import { CustomiseForm, FormFooter, type useCustomiseDraft } from './customise-form.tsx'

export function CustomiseDrawer({
  open,
  onClose,
  look,
  mostPlayed,
  links,
}: {
  open: boolean
  onClose: () => void
  look: ReturnType<typeof useCustomiseDraft>
  mostPlayed: string[]
  links: LinkedAccount[]
}) {
  const [confirming, setConfirming] = useState(false)
  const [top, setTop] = useState(56)
  // Unsaved changes: ask first. Otherwise close (the preview drops with the draft).
  const close = () => {
    if (look.dirty) setConfirming(true)
    else discard()
  }
  const discard = () => {
    setConfirming(false)
    look.reset()
    onClose()
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (o) setTop(document.querySelector('header')?.getBoundingClientRect().bottom ?? 56)
        else close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={(e) => {
            e.preventDefault()
            close()
          }}
          // The page behind is the live preview, not a dismiss target.
          onInteractOutside={(e) => e.preventDefault()}
          style={{ '--drawer-top': `${Math.max(0, top)}px` } as React.CSSProperties}
          className="fixed z-40 flex flex-col bg-raised-2 outline-none max-md:inset-x-0 max-md:bottom-0 max-md:h-[72dvh] max-md:rounded-t-xl max-md:seam-t max-md:motion-safe:animate-[fc-sheet-up_200ms_ease-out] md:top-(--drawer-top) md:right-0 md:bottom-0 md:w-[400px] md:border-l md:border-seam md:motion-safe:animate-[fc-fade-in_150ms_ease-out]"
        >
          <div className="flex items-center justify-between gap-3 px-[18px] pt-4 pb-3">
            <Dialog.Title className="font-label text-24 leading-tight font-bold">Customise profile</Dialog.Title>
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="grid size-9 cursor-pointer place-items-center rounded-fc text-fg-faint hover:bg-raised hover:text-fg max-md:size-11"
            >
              <X aria-hidden="true" className="size-[18px]" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px] pb-4">
            <CustomiseForm
              value={look.draft}
              onChange={look.change}
              mostPlayed={mostPlayed}
              bioError={look.bioError}
              links={links}
            />
          </div>
          <FormFooter
            className="px-[18px] py-3 seam-t"
            dirty={look.dirty}
            saving={look.saving}
            confirming={confirming}
            onCancel={close}
            onSave={() => void look.save()}
            onKeep={() => setConfirming(false)}
            onDiscard={discard}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
