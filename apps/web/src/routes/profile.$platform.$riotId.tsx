import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { type DemoState, demoStates, ProfilePage, useDemoProfile } from '@towerdive/ui'

/** "Name-TAG" in the URL; the tag is everything after the last dash. */
function parseSlug(slug: string) {
  const i = slug.lastIndexOf('-')
  return i > 0 ? { gameName: slug.slice(0, i), tagLine: slug.slice(i + 1) } : undefined
}

export const Route = createFileRoute('/profile/$platform/$riotId')({
  // ?state= previews the profile's states on synthetic data (loading, error, empty, thin, long).
  validateSearch: (search: Record<string, unknown>): { state?: DemoState | undefined } => ({
    state: demoStates.find((s) => s === search.state),
  }),
  head: ({ params }) => {
    const id = parseSlug(params.riotId)
    return { meta: [{ title: id ? `${id.gameName}#${id.tagLine} · towerdive` : 'towerdive' }] }
  },
  component: ProfileRoute,
})

function ProfileRoute() {
  const { platform, riotId } = Route.useParams()
  const { state = 'ready' } = Route.useSearch()
  return <Profile key={`${platform}/${riotId}/${state}`} slug={riotId} state={state} />
}

function Profile({ slug, state }: { slug: string; state: DemoState }) {
  const navigate = useNavigate()
  const props = useDemoProfile({
    initial: state,
    riotId: parseSlug(slug),
    onSearch: (id) =>
      navigate({
        to: '/profile/$platform/$riotId',
        params: { platform: 'euw', riotId: `${id.gameName}-${id.tagLine}` },
      }),
  })
  return <ProfilePage {...props} />
}
