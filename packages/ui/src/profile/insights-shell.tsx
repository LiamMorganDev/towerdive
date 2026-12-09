import { Panel } from '../components/panel.tsx'

const SECTIONS = [
  ['Win conditions', 'What your wins have in common'],
  ['Side split', 'Blue side vs red side, for you'],
  ['Champions & roles', 'Where your games actually go'],
  ['Lane matchups', 'Your best and worst lane opponents'],
  ['Habits & form', 'Session fatigue, streaks, time of day'],
  ['Patch drift', 'How each patch moved you'],
  ['Season card', 'Your season, one screen'],
  ['Playstyle', 'How you play compared to your rank'],
] as const

/** Insights tab shell (SPEC §3.1). Sections are listed so the shape is clear; none are computed yet. */
export function InsightsShell() {
  return (
    <Panel id="insights-h" title="More insights" aside="Coming with the stats crawler">
      <p className="max-w-[60ch] px-4 py-4 text-fg-sub">
        Insights read your own games for patterns. Win levers above are the first one live; the rest land here as the
        crawler fills them in.
      </p>
      <ul className="grid sm:grid-cols-2">
        {SECTIONS.map(([title, what]) => (
          <li key={title} className="px-4 py-3 seam-t">
            <h3 className="font-semibold text-fg">{title}</h3>
            <p className="text-[13px] text-fg-faint">{what}</p>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
