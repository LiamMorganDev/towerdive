import { createRouter } from '@tanstack/react-router'
import { setEntityNamesLoader } from '@towerdive/ui'
import { routeTree } from './routeTree.gen.ts'
import { getEntityNames } from './server/stats.ts'

export function getRouter() {
  // Match-row item icons name themselves from these (tip + link) once the page is up.
  setEntityNamesLoader(() => getEntityNames())
  return createRouter({ routeTree, scrollRestoration: true })
}
