import { cn } from '../lib/utils.ts'

/** Same switch as the League client menu's auto-import. */
export function Switch({
  id,
  checked,
  label,
  onChange,
  disabled,
  describedBy,
}: {
  id?: string | undefined
  checked: boolean
  label: string
  onChange?: ((on: boolean) => void) | undefined
  disabled?: boolean | undefined
  describedBy?: string | undefined
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-[10px] after:absolute after:top-[3px] after:left-[3px] after:size-3.5 after:rounded-full after:transition-transform after:duration-150 after:ease-out disabled:cursor-default',
        checked ? 'bg-accent after:translate-x-4 after:bg-accent-ink' : 'bg-seam after:bg-fg-faint',
      )}
    />
  )
}
