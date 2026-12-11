import { createServerFn } from '@tanstack/react-start'
import { client } from './api.ts'

export const getChampionPage = createServerFn({ method: 'GET' })
  .validator((d: { champion: string }) => {
    // Data Dragon ids are letters/digits only ("MonkeyKing", "KSante"); reject anything else before it reaches a URL.
    if (typeof d.champion !== 'string' || !/^[a-z0-9]{1,40}$/i.test(d.champion)) throw new Error('bad champion')
    return { champion: d.champion.toLowerCase() }
  })
  .handler(({ data }) => client().getChampionPage(data.champion))
