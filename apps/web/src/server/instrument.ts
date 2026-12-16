import { captureException, startSentry } from '@towerdive/shared/sentry-node'
import { definePlugin } from 'nitro'

export default definePlugin((app) => {
  startSentry('web-server')
  app.hooks.hook('error', (error) => {
    if ('status' in error && typeof error.status === 'number' && error.status < 500) return
    captureException(error)
  })
})
