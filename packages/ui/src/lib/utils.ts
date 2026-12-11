import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The theme's numeric type scale (text-10 … text-40) is font size; without this, tailwind-merge reads it as a
// colour and drops it whenever a text colour follows (e.g. `text-24` + `text-fg`).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['10', '11', '12', '13', '14', '16', '17', '20', '22', '24', '30', '40', '52', '72'] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
