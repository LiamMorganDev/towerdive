import { readFileSync } from 'node:fs'

/** Site/server version: the root package.json, read once (bumped on each server release, docs/DEPLOY.md). */
export const appVersion: string = (
  JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as { version: string }
).version

/** The api process start, shown as "deployed". */
export const startedAt = new Date()
