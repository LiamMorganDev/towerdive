import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { CrawlerView } from '@towerdive/ui/admin'

type Search = { host?: string | undefined }

export const Route = createFileRoute('/admin/crawler')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    host: typeof s.host === 'string' && s.host ? s.host.slice(0, 20) : undefined,
  }),
  head: () => ({ meta: [{ title: 'Crawler · Admin · towerdive' }] }),
  component: function AdminCrawler() {
    const { host } = Route.useSearch()
    const navigate = useNavigate()
    return (
      <CrawlerView host={host} onHost={(h) => navigate({ to: '/admin/crawler', search: { host: h }, replace: true })} />
    )
  },
})
