import { useNavigate } from '@tanstack/react-router'

/** In-app routing for the item / rune / shard pages: links stay client-side. */
export function useEntityNav() {
  const navigate = useNavigate()
  return {
    onNavigate: (href: string) => navigate({ href }),
  }
}
