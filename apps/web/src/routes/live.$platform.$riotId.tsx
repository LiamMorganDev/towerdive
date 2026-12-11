import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { type LiveDemoState, LiveView, liveDemoStates } from '@towerdive/ui'
import { getLiveArt, getLiveGame } from '../server/profile.ts'

export const Route = createFileRoute('/live/$platform/$riotId')({
  validateSearch: (search: Record<string, unknown>): { state?: LiveDemoState | undefined } => ({
    state: liveDemoStates.find((s) => s === search.state),
  }),
  head: ({ params }) => {
    const i = params.riotId.lastIndexOf('-')
    const name = i > 0 ? `${params.riotId.slice(0, i)}#${params.riotId.slice(i + 1)}` : params.riotId
    return { meta: [{ title: `${name} · Live game · towerdive` }] }
  },
  component: LiveRoute,
})

function LiveRoute() {
  const { platform, riotId } = Route.useParams()
  const { state } = Route.useSearch()
  const navigate = useNavigate()
  return (
    <LiveView
      key={`${platform}/${riotId}/${state}`}
      platform={platform}
      slug={riotId}
      demo={state}
      loadGame={(d) => getLiveGame({ data: d })}
      loadArt={() => getLiveArt()}
      onNavigate={(href) => navigate({ href })}
    />
  )
}
