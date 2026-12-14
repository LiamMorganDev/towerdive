import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { SquadsHub, type SquadsHubState, useAccount, useNavSquads } from '@towerdive/ui'
import { createSquad, getMySquads, getSquadSuggestions } from '../server/squads.ts'

export const Route = createFileRoute('/squads')({
  validateSearch: (search: Record<string, unknown>): { new?: 1 | undefined } => ({
    new: search.new === '1' || search.new === 1 || search.new === true ? 1 : undefined,
  }),
  loader: async () => {
    try {
      const data = await getMySquads()
      return { ok: true as const, data }
    } catch {
      return { ok: false as const, data: null }
    }
  },
  head: () => ({ meta: [{ title: 'Squads · towerdive' }] }),
  component: SquadsRoute,
})

function SquadsRoute() {
  const loaded = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const router = useRouter()
  const { account } = useAccount()
  const { refresh: refreshNavSquads } = useNavSquads()

  const state: SquadsHubState = !account
    ? { status: 'signedout' }
    : !loaded.ok
      ? { status: 'error', message: "Couldn't reach towerdive. Try again in a moment." }
      : loaded.data
        ? { status: 'ready', data: loaded.data }
        : { status: 'signedout' }

  return (
    <SquadsHub
      state={state}
      initialCreate={search.new === 1}
      onRetry={() => void router.invalidate()}
      onCreate={async (input) => {
        const res = await createSquad({ data: input })
        if (res.ok) refreshNavSquads?.()
        return res
      }}
      loadSuggestions={(params) => getSquadSuggestions({ data: params })}
      onNavigate={(href) => navigate({ href })}
    />
  )
}
