import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@towerdive/ui'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">towerdive</h1>
      <Button>Search a summoner</Button>
      <p className="text-sm opacity-70">
        towerdive isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
        officially involved in producing or managing Riot Games properties.
      </p>
    </main>
  )
}
