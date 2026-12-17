import { type AdminSentry, adminSentrySchema, type SentryStatus } from '@towerdive/shared'

const project = '4512613613699152'
const url = 'https://towerdive.sentry.io/issues/'
const services: Record<string, string> = {
  database: 'Database',
  desktop: 'Desktop',
  web: 'Web',
  'web-server': 'Web',
  api: 'API',
  worker: 'Worker',
  migration: 'Database',
}

export function sentryReader(token: string | undefined) {
  return async (status: SentryStatus): Promise<AdminSentry> => {
    if (!token) return null
    const query = new URLSearchParams({
      project,
      query: `is:${status}`,
      sort: 'date',
      limit: '100',
      groupStatsPeriod: '',
    })
    const response = await fetch(`https://de.sentry.io/api/0/organizations/towerdive/issues/?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error(`Sentry issues HTTP ${response.status}`)
    const rows = (await response.json()) as {
      id: string
      title: string
      culprit: string | null
      count: string
      lastSeen: string
      metadata?: { value?: string }
    }[]
    const issues = rows.map(({ id, title, culprit, count, lastSeen, metadata }) => {
      // The Issues endpoint omits tags. Our scrubber prefixes every exception value with the service.
      const key = metadata?.value?.split(' ')[0] ?? ''
      const service = Object.hasOwn(services, key) ? services[key] : 'Other'
      return {
        id,
        title,
        culprit: culprit || '',
        count: Number(count),
        lastSeen,
        service,
        url: `${url + encodeURIComponent(id)}/`,
      }
    })
    return adminSentrySchema.parse({ url: `${url}?project=${project}`, issues })
  }
}
