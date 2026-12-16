import type { MatchParticipant } from '@towerdive/shared'
import { ChevronDown, Copy, Download } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { type RefObject, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Button } from '../components/button.tsx'
import { showToast } from '../components/toast.tsx'
import { cn } from '../lib/utils.ts'
import type { GameSummaryRecord } from './model.ts'
import { CARD_H, CARD_W, type CardArt, ShareCard } from './share-card.tsx'

/** Desktop: the native Save-as dialog + file write. Resolves false when the user cancels. */
export type SavePng = (png: Blob, fileName: string) => Promise<boolean>

/**
 * The card node as a 1080×900 PNG. The reveal is switched off first: html-to-image copies each element's computed
 * styles, and a copied entrance animation would paint its first (blank) frame.
 */
export async function cardPng(node: HTMLElement): Promise<Blob> {
  node.removeAttribute('data-reveal')
  await Promise.all(
    [...node.querySelectorAll('img')].map((img) => (img.complete ? null : img.decode().catch(() => null))),
  )
  const { toBlob } = await import('html-to-image') // loaded on first share, not with the page
  const blob = await toBlob(node, {
    width: CARD_W,
    height: CARD_H,
    pixelRatio: 1,
    style: { transform: 'none', visibility: 'visible' },
  })
  if (!blob) throw new Error('the card rendered empty')
  return blob
}

/**
 * Copy the card without the summary page open (the game-over toast's "Copy card"): render it offscreen at full size,
 * paint it, copy it, drop it.
 */
export async function copyCard(record: GameSummaryRecord, art: CardArt | null, player: MatchParticipant | null) {
  const host = Object.assign(document.createElement('div'), { ariaHidden: 'true' })
  host.style.cssText = `position:fixed;left:-${CARD_W * 2}px;top:0;width:${CARD_W}px;pointer-events:none`
  document.body.append(host)
  const root = createRoot(host)
  let node: HTMLDivElement | null = null
  try {
    flushSync(() =>
      root.render(
        <ShareCard
          record={record}
          art={art}
          player={player}
          reveal={false}
          cardRef={(n) => {
            node = n
          }}
        />,
      ),
    )
    const card = node as HTMLDivElement | null
    if (!card) throw new Error('card did not render')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardPng(card) })])
    showToast({ id: 'share-card', title: 'Image copied', meta: 'Paste it into Discord, X or a group chat.' })
  } catch (e) {
    console.error('share card', e)
    showToast({
      id: 'share-card',
      tone: 'error',
      title: 'Couldn’t copy the image',
      meta: 'Open the summary and try again.',
    })
  } finally {
    root.unmount()
    host.remove()
  }
}

/** Browser fallback (no native dialog): a download. */
const download: SavePng = async (png, name) => {
  const url = URL.createObjectURL(png)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

const menuItem =
  'flex cursor-pointer items-center gap-2 rounded-[4px] px-2.5 py-2 text-14 text-fg outline-none data-[highlighted]:bg-seam [&_svg]:size-4 [&_svg]:text-fg-faint'

/** Split button under the card: Copy image, and ▾ Copy image / Save PNG…. */
export function ShareActions({
  card,
  fileName,
  onSave = download,
  className,
}: {
  card: RefObject<HTMLElement | null>
  fileName: string
  onSave?: SavePng | undefined
  className?: string | undefined
}) {
  const [busy, setBusy] = useState(false)
  const run = async (what: 'copy' | 'save') => {
    const node = card.current
    if (!node || busy) return
    setBusy(true)
    try {
      if (what === 'copy') {
        // The promise form keeps the clipboard write inside the click's user activation while the PNG renders.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardPng(node) })])
        showToast({ id: 'share-card', title: 'Image copied', meta: 'Paste it into Discord, X or a group chat.' })
      } else if (await onSave(await cardPng(node), fileName)) {
        showToast({ id: 'share-card', title: 'Saved', meta: fileName })
      }
    } catch (e) {
      console.error('share card', e)
      showToast({
        id: 'share-card',
        tone: 'error',
        title: what === 'copy' ? 'Couldn’t copy the image' : 'Couldn’t save the image',
        meta: what === 'copy' ? 'Try Save PNG instead, or try again.' : 'Pick another folder, or try again.',
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={cn('flex', className)}>
      <Button className="rounded-r-none" disabled={busy} aria-busy={busy || undefined} onClick={() => run('copy')}>
        <Copy aria-hidden="true" />
        Copy image
      </Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            aria-label="More share options"
            disabled={busy}
            className="rounded-l-none border-l border-l-[color-mix(in_oklab,var(--color-accent-ink)_30%,var(--color-accent))] px-2.5"
          >
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            className="z-50 min-w-[200px] rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
          >
            <DropdownMenu.Item className={menuItem} onSelect={() => run('copy')}>
              <Copy aria-hidden="true" />
              Copy image
            </DropdownMenu.Item>
            <DropdownMenu.Item className={menuItem} onSelect={() => run('save')}>
              <Download aria-hidden="true" />
              Save PNG…
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}
