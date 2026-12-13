import type { Release, ReleaseSurface } from '@towerdive/shared'
import { ExternalLink, Tag } from 'lucide-react'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { cn } from '../lib/utils.ts'
import { useAdminApi } from './api.ts'
import { COPY } from './copy.ts'
import { dayMonthYear, dayTime } from './format.ts'
import { Chip, EmptyBlock, ErrorBlock, hintClass, PageHead, useAdminVersions } from './parts.tsx'
import { useQuery } from './use-query.ts'

const v = (s: string) => s.replace(/^v?/, 'v')

/** One entry on the timeline rail (decision 14): dot, version, date, Live chip, GitHub link, bold-lead bullets. */
function Entry({ r, surface, live, chip }: { r: Release; surface: ReleaseSurface; live: boolean; chip: boolean }) {
  return (
    <li className="relative pb-[18px] pl-[22px] last:pb-0">
      <span
        aria-hidden="true"
        className="absolute top-[5px] left-0 size-3 rounded-full bg-ground shadow-[inset_0_0_0_2px_var(--color-accent)]"
      />
      <div className="flex flex-wrap items-baseline gap-2">
        {chip && <Chip accent={surface === 'site'}>{surface === 'site' ? 'Site' : 'Desktop'}</Chip>}
        <h3 className="font-label text-20 leading-tight font-bold">{v(r.version)}</h3>
        <span className={hintClass}>{dayMonthYear(r.date)}</span>
        {live && <Chip accent>Live</Chip>}
        <span className="flex-1" />
        <a
          href={r.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-6 items-center gap-1 rounded-[3px] px-1 text-12 text-fg-faint hover:text-accent max-md:min-h-11"
        >
          GitHub <ExternalLink aria-hidden="true" className="size-3" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
      {r.bullets.length > 0 && (
        <ul className="mt-1.5 list-disc pl-[18px]">
          {r.bullets.map((b) => (
            <li key={`${b.lead}${b.text}`} className="my-[3px] text-fg-sub">
              <b className="font-semibold text-fg">{b.lead}</b> {b.text}
            </li>
          ))}
        </ul>
      )}
      {r.behindTheScenes && (
        <p className={cn('mt-1.5', hintClass)}>
          <b className="font-semibold">Behind the scenes:</b> {r.behindTheScenes}
        </p>
      )}
    </li>
  )
}

function Rail({ list, surface, chips }: { list: Release[]; surface: ReleaseSurface; chips?: boolean }) {
  return (
    <ol className="relative p-4 before:absolute before:top-[22px] before:bottom-[22px] before:left-[21px] before:w-0.5 before:bg-seam">
      {list.map((r, i) => (
        <Entry key={r.tag} r={r} surface={surface} live={i === 0} chip={!!chips} />
      ))}
    </ol>
  )
}

/** Releases: Site | Desktop rails on a desktop, one merged feed with chips on a phone. */
export function ReleasesView() {
  const api = useAdminApi()
  const q = useQuery('releases', () => api.releases())
  const ver = useAdminVersions()
  const d = q.data
  const head = <PageHead title="Releases" aside="Last 10 from GitHub · cached 10 min" />
  if (q.loading && !d)
    return (
      <>
        {head}
        <div role="status" aria-busy="true" className="grid gap-4 lg:grid-cols-2">
          <span className="sr-only">Loading releases</span>
          <Skeleton className="h-[320px] rounded-fc" />
          <Skeleton className="h-[320px] rounded-fc" />
        </div>
      </>
    )
  if (!d)
    return (
      <>
        {head}
        <ErrorBlock copy={COPY.releases.error} onRetry={q.refetch} />
      </>
    )
  if (d.site.length === 0 && d.desktop.length === 0)
    return (
      <>
        {head}
        <EmptyBlock icon={<Tag />} copy={COPY.releases.empty} />
      </>
    )
  const siteV = d.site[0]?.version ?? ver?.site
  const deskV = d.desktop[0]?.version ?? ver?.desktop
  const merged = [
    ...d.site.map((r, i) => ({ r, surface: 'site' as const, i })),
    ...d.desktop.map((r, i) => ({ r, surface: 'desktop' as const, i })),
  ].sort((a, b) => b.r.date.localeCompare(a.r.date))
  return (
    <>
      {head}
      <div className="grid items-start gap-4 max-lg:hidden lg:grid-cols-2">
        <Panel
          title={`Site${siteV ? ` · ${v(siteV)} live` : ''}`}
          aside={ver ? `Deployed ${dayTime(ver.deployedAt)}` : undefined}
        >
          {d.site.length ? (
            <Rail list={d.site} surface="site" />
          ) : (
            <p className="p-4 text-14 text-fg-sub">{COPY.releases.empty}</p>
          )}
        </Panel>
        <Panel title={`Desktop${deskV ? ` · ${v(deskV)}` : ''}`} aside="Auto-updates on launch">
          {d.desktop.length ? (
            <Rail list={d.desktop} surface="desktop" />
          ) : (
            <p className="p-4 text-14 text-fg-sub">{COPY.releases.empty}</p>
          )}
        </Panel>
      </div>
      <Panel title="Site and desktop" className="lg:hidden">
        <ol className="relative p-4 before:absolute before:top-[22px] before:bottom-[22px] before:left-[21px] before:w-0.5 before:bg-seam">
          {merged.map(({ r, surface, i }) => (
            <Entry key={r.tag} r={r} surface={surface} live={i === 0} chip />
          ))}
        </ol>
      </Panel>
    </>
  )
}
