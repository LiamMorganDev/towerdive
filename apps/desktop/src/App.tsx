import { Button } from '@facecheck/ui'

export function App() {
  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">facecheck</h1>
      <Button>Connect to League client</Button>
      <p className="text-sm opacity-70">
        facecheck isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
        officially involved in producing or managing Riot Games properties.
      </p>
    </main>
  )
}
