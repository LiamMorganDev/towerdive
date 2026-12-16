import { Slider } from 'radix-ui'
import { useId } from 'react'
import { motifOpacity } from './riot-art.tsx'

/**
 * Theme motif strength, 0-100 % in 5 % steps (Edit look + Squad look, under the theme). The 40px tile shows the
 * current theme's header ground with the motif at that strength, so the effect reads even with the header off-screen.
 */
export function TextureSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const id = useId()
  return (
    <div className="mt-4 flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <span id={id} className="label-caps text-11 text-fg-faint">
          Texture
        </span>
        <span aria-hidden="true" className="text-13 font-semibold text-fg tabular-nums">
          {value}%
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="relative size-10 shrink-0 overflow-hidden rounded-fc border border-seam-strong bg-(image:--fc-header-ground) bg-cover"
        >
          <span
            className="absolute inset-0 bg-(image:--fc-motif) bg-size-(--fc-motif-size)"
            style={{ opacity: motifOpacity(value / 100) }}
          />
        </span>
        <Slider.Root
          value={[value]}
          onValueChange={([v]) => v != null && onChange(v)}
          min={0}
          max={100}
          step={5}
          className="relative flex h-6 flex-1 touch-none items-center select-none max-md:h-11"
        >
          <Slider.Track className="relative h-1 grow overflow-hidden rounded-full bg-seam-strong">
            <Slider.Range className="absolute h-full bg-accent" />
          </Slider.Track>
          <Slider.Thumb
            aria-labelledby={id}
            aria-valuetext={`${value}%`}
            className="block size-4 cursor-grab rounded-full border-2 border-ground bg-accent shadow-[0_0_0_1px_var(--color-accent)] active:cursor-grabbing"
          />
        </Slider.Root>
      </div>
    </div>
  )
}
