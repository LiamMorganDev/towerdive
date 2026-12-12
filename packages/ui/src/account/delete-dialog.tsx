import type { Account } from '@towerdive/shared'
import { useId, useState } from 'react'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { PROVIDER_NAME } from './provider-marks.tsx'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Decision 14 B: "Leaving the rift?", what goes vs what stays, type DELETE to enable the red button. */
export function DeleteAccountDialog({
  account,
  open,
  onOpenChange,
  onDelete,
}: {
  account: Account
  open: boolean
  onOpenChange: (open: boolean) => void
  onDelete: () => Promise<void>
}) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const id = useId()
  const ok = typed === 'DELETE'
  return (
    <AppDialog
      open={open}
      wide
      onOpenChange={(o) => {
        if (busy) return
        if (!o) setTyped('')
        onOpenChange(o)
      }}
      title="Leaving the rift?"
      description="No hard feelings. This can't be undone."
    >
      <div className="mb-3 grid grid-cols-2 gap-2 max-[389px]:grid-cols-1">
        <div>
          <div className="pt-2 pb-1 label-caps text-11 text-fg-faint">Deleted</div>
          <p className="text-12 text-fg-sub">
            Sign-in ({account.providers.map((p) => PROVIDER_NAME[p]).join(', ')})
            <br />
            {plural(account.linked.length, 'linked League account')}
            <br />
            {plural(account.favourites.length, 'favourite')}
            <br />
            Synced settings
          </p>
        </div>
        <div>
          <div className="pt-2 pb-1 label-caps text-11 text-fg-faint">Stays</div>
          <p className="text-12 text-fg-sub">Public Riot profiles and match history on towerdive</p>
        </div>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!ok || busy) return
          setBusy(true)
          setFailed(false)
          try {
            await onDelete()
          } catch {
            setFailed(true)
            setBusy(false)
          }
        }}
      >
        <label htmlFor={id} className="mb-1 block text-12 text-fg-sub">
          Type DELETE to confirm
        </label>
        <input
          id={id}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="h-10 w-full rounded-fc bg-ground px-2.5 text-16 text-fg seam outline-none focus-visible:border-accent"
        />
        {failed && (
          <p role="alert" className="mt-2 text-12 text-loss">
            Couldn't delete the account. Check your connection and try again.
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={!ok || busy}
            className="border-[color-mix(in_oklab,var(--color-loss)_50%,var(--color-seam))] text-loss hover:border-loss hover:text-loss"
          >
            {busy ? 'Deleting…' : 'Delete account'}
          </Button>
        </div>
      </form>
    </AppDialog>
  )
}
