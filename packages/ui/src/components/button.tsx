import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type * as React from 'react'
import { cn } from '../lib/utils.ts'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-fc label-caps text-13 transition-[color,background-color,border-color,transform] duration-150 ease-out-expo active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-accent text-accent-ink hover:bg-accent/85 active:bg-accent/75',
        outline: 'seam bg-ground text-fg hover:border-accent hover:text-accent active:bg-raised',
        ghost: 'text-fg-sub hover:bg-raised hover:text-fg active:bg-seam',
        /** Outline in the loss colour: delete, unlink, sign out everywhere. */
        danger:
          'border border-[color-mix(in_oklab,var(--color-loss)_50%,var(--color-seam))] bg-ground text-loss hover:border-loss active:bg-raised',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3',
        lg: 'h-10 px-6',
        icon: 'size-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { buttonVariants }
