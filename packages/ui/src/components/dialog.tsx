import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import type { ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

/**
 * The centred dialog: 72% ground scrim, raised panel 90px from the top (phone: 16px gutters), ✕ close, title in the
 * display face. Esc and the scrim close it. Sign-in, favourites full and delete account use it.
 */
export function AppDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
  className,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  /** 460px instead of 420px (lists, two columns). */
  wide?: boolean | undefined
  className?: string | undefined
  /** Radix focus hooks: `preventDefault()` and focus something else (the first field, the opener). */
  onOpenAutoFocus?: ((e: Event) => void) | undefined
  onCloseAutoFocus?: ((e: Event) => void) | undefined
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ground/72 motion-safe:animate-[fc-fade-in_150ms_ease-out]" />
        <Dialog.Content
          {...(!description && { 'aria-describedby': undefined })}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            'fixed top-[90px] left-1/2 z-50 max-h-[calc(100dvh-110px)] w-[calc(100%-32px)] -translate-x-1/2 overflow-y-auto rounded-fc bg-raised p-5 seam outline-none motion-safe:animate-[fc-fade-in_150ms_ease-out]',
            wide ? 'max-w-[460px]' : 'max-w-[420px]',
            className,
          )}
        >
          <Dialog.Close
            aria-label="Close"
            className="absolute top-2 right-2 grid size-9 cursor-pointer place-items-center rounded-fc text-fg-faint hover:bg-raised-2 hover:text-fg max-md:size-11"
          >
            <X aria-hidden="true" className="size-[18px]" />
          </Dialog.Close>
          <Dialog.Title className="mb-1 pr-10 font-label text-24 leading-tight font-bold text-fg">{title}</Dialog.Title>
          {description && <Dialog.Description className="mb-4 text-14 text-fg-sub">{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
