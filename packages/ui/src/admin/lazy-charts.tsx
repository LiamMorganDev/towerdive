import { type ComponentProps, lazy, Suspense } from 'react'
import { Skeleton } from '../components/skeleton.tsx'

// Recharts is heavy: it loads with the first admin chart, never with the rest of the site.
const SignupsChartL = lazy(() => import('./charts.tsx').then((m) => ({ default: m.SignupsChart })))
const SparkL = lazy(() => import('./charts.tsx').then((m) => ({ default: m.Spark })))
const SourceBarsL = lazy(() => import('./charts.tsx').then((m) => ({ default: m.SourceBars })))
const ThroughputChartL = lazy(() => import('./charts.tsx').then((m) => ({ default: m.ThroughputChart })))
const RiotTrendChartL = lazy(() => import('./charts.tsx').then((m) => ({ default: m.RiotTrendChart })))

const wrap = (h: string) => <Skeleton className={`w-full rounded-fc ${h}`} />

export const SignupsChart = (p: ComponentProps<typeof SignupsChartL>) => (
  <Suspense fallback={wrap('h-[220px]')}>
    <SignupsChartL {...p} />
  </Suspense>
)
export const Spark = (p: ComponentProps<typeof SparkL>) => (
  <Suspense fallback={wrap('h-10')}>
    <SparkL {...p} />
  </Suspense>
)
export const SourceBars = (p: ComponentProps<typeof SourceBarsL>) => (
  <Suspense fallback={wrap('h-[84px]')}>
    <SourceBarsL {...p} />
  </Suspense>
)
export const ThroughputChart = (p: ComponentProps<typeof ThroughputChartL>) => (
  <Suspense fallback={wrap('h-[220px]')}>
    <ThroughputChartL {...p} />
  </Suspense>
)
export const RiotTrendChart = (p: ComponentProps<typeof RiotTrendChartL>) => (
  <Suspense fallback={wrap('h-24')}>
    <RiotTrendChartL {...p} />
  </Suspense>
)
