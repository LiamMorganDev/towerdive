import { Panel } from '../components/panel.tsx'

/** Insights sections not built yet (SPEC §3.1); each leaves this list when it goes live. */
const PENDING = [
  ['Win conditions', 'What your wins have in common'],
  ['Champions & roles', 'Where your games actually go'],
  ['Patch drift', 'How each patch moved you'],
  ['Season card', 'Your season, one screen'],
  ['Playstyle', 'How you play compared to your rank'],
] as const

export function InsightsShell() {
  return (
    <Panel id="insights-h" title="More insights" aside="Coming with the stats crawler">
      <ul className="grid sm:grid-cols-2">
        {PENDING.map(([title, what]) => (
          <li key={title} className="px-4 py-2.5 seam-t first:border-t-0 sm:[&:nth-child(2)]:border-t-0">
            <h3 className="font-semibold text-fg">
              {title}
              <span className="ml-1.5 rounded-[3px] bg-seam px-1.5 align-[2px] label-caps text-10 leading-4 text-fg-sub">
                Soon
              </span>
            </h3>
            <p className="text-13 text-fg-faint">{what}</p>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
