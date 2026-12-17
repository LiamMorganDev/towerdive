import { createServerFn } from '@tanstack/react-start'
import { ddStatic, type Player } from '@towerdive/client'
import { type Role, roleSchema } from '@towerdive/shared'
import { client } from './api.ts'

/** Every champion for the read-only champ select page and its banner (Data Dragon, cached per process). */
export const getCsChampions = createServerFn({ method: 'GET' }).handler(async () =>
  (await ddStatic()).champions.map((c) => ({ key: Number(c.key), id: c.id, name: c.name, tags: c.tags, info: c.info })),
)

/** Your record vs each enemy champion (the companion's scout and lane panels). */
export const getVsChampions = createServerFn({ method: 'GET' })
  .validator((d: Player & { role: Role }) => {
    if (!/^[a-z]{2,4}$/.test(d.platform) || typeof d.riotId !== 'string' || d.riotId.length > 40)
      throw new Error('bad player')
    return { platform: d.platform, riotId: d.riotId, role: roleSchema.parse(d.role) }
  })
  .handler(({ data }) => client().getVsChampions(data))
