import { championKeySchema, type Health, type MergedBuild } from '@towerdive/shared'
import { Hono } from 'hono'

export type AppDeps = {
  /** Newest-patch build per role for one champion. */
  latestMergedBuilds: (championKey: number) => Promise<MergedBuild[]>
}

export function createApp(deps: AppDeps) {
  return new Hono()
    .get('/health', (c) => c.json({ status: 'ok', service: 'api' } satisfies Health))
    .get('/builds/:championKey', async (c) => {
      const key = championKeySchema.safeParse(Number(c.req.param('championKey')))
      if (!key.success) return c.json({ error: 'bad champion key' }, 400)
      return c.json({ builds: await deps.latestMergedBuilds(key.data) })
    })
}

// Hono RPC client type for web + desktop.
export type AppType = ReturnType<typeof createApp>
