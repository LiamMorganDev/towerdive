import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

const SIZES = {
  // In-shell panels (StatsMessage): 20px heading.
  md: { h: 'mb-1.5 text-20', p: 'mb-3' },
  // Full-page error screen: the 24px headline.
  lg: { h: 'mb-2 text-24 leading-[1.25]', p: 'mb-5' },
}

/**
 * The centred message stack: optional mark, condensed headline, a 46ch fg-sub body, then the caller's extras and
 * actions as direct children (so a stagger on `className` reaches each line). Used by StatsMessage and the error screen.
 */
export function CenteredMessage({
  mark,
  title,
  body,
  heading: H = 'h2',
  size = 'md',
  className,
  children,
  ...rest
}: Omit<ComponentProps<'div'>, 'title'> & {
  mark?: ReactNode
  title: ReactNode
  body: ReactNode
  heading?: 'h1' | 'h2'
  size?: keyof typeof SIZES
}) {
  const s = SIZES[size]
  return (
    <div className={cn('text-center', className)} {...rest}>
      {mark}
      <H className={cn('font-label font-bold text-fg [overflow-wrap:anywhere]', s.h)}>{title}</H>
      <p className={cn('mx-auto max-w-[46ch] text-fg-sub', s.p)}>{body}</p>
      {children}
    </div>
  )
}
