import type { Health } from '@towerdive/shared'
import { Hono } from 'hono'

export const app = new Hono().get('/health', (c) => c.json({ status: 'ok', service: 'api' } satisfies Health))

// Hono RPC client type for web + desktop.
export type AppType = typeof app
