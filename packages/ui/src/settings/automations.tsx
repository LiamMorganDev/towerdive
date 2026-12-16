import { MousePointerClick } from 'lucide-react'
import { type CSSProperties, type ReactNode, useState } from 'react'
import type { DesktopNav } from '../client/lcu-status.tsx'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { cn } from '../lib/utils.ts'
import { Segmented } from '../tiers/parts.tsx'
import { HoverEditor } from './hover-editor.tsx'
import { Switch } from './switch.tsx'

type Configure = 'hover' | 'import'

/** One automation card (approved mock 2026-12-16: picture on top, whole card toggles, dimmed picture when off). */
type AutomationDef = {
  id: string
  /** When in the game it acts: the timeline the cards are ordered by. */
  moment: 'Queue' | 'Champ select' | 'In game' | 'After the game'
  title: string
  description: string
  /** Clicks in the League client for you (footer meta "Acts in client"). */
  acts?: boolean
  /** Requirement chip beside the title. */
  note?: string
  configure?: { kind: Configure; label: string }
  checked: boolean
  onChange: (on: boolean) => void
  scene: Scene
}

// ─── Pictures: tiny drawn scenes of the screen each automation acts on; `Hl` is the bit it touches ───

type Scene = (hl: string) => ReactNode
const c = (v: string) => `var(--color-${v})`
const mix = (v: string, pct: number, base = 'transparent') => `color-mix(in srgb, ${c(v)} ${pct}%, ${base})`
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const I = ({ s }: { s: CSSProperties }) => <i className="absolute" style={s} />
const Hl = ({ cls, s, children }: { cls: string; s: CSSProperties; children?: ReactNode }) => (
  <b className={cn('absolute', cls)} style={s}>
    {children}
  </b>
)
const word = (size: number): CSSProperties => ({
  fontFamily: 'var(--font-label)',
  fontWeight: 700,
  fontSize: size,
  lineHeight: 1,
  letterSpacing: '.08em',
  display: 'grid',
  placeItems: 'center',
})

const scenes = {
  accept: (hl) => (
    <>
      <I s={{ inset: '18% 30%', borderRadius: 6, border: `1px solid ${c('seam-strong')}`, background: c('seam') }} />
      <I
        s={{
          left: '50%',
          top: '26%',
          width: '22%',
          aspectRatio: 1,
          transform: 'translateX(-50%)',
          borderRadius: '50%',
          border: `2px solid ${c('seam-strong')}`,
        }}
      />
      <Hl
        cls={hl}
        s={{
          left: '36%',
          width: '28%',
          top: '58%',
          height: '13%',
          borderRadius: 3,
          background: c('accent'),
          color: c('accent-ink'),
          ...word(9),
        }}
      >
        ACCEPT
      </Hl>
      <I s={{ left: '30%', bottom: '18%', width: '24%', height: 3, background: c('accent'), opacity: 0.7 }} />
    </>
  ),
  hover: (hl) => (
    <>
      {range(3).map((i) => (
        <I
          key={`b${i}`}
          s={{
            left: `${33 + i * 12}%`,
            top: '14%',
            width: '9%',
            aspectRatio: 1,
            borderRadius: 3,
            background: mix('loss', 30, c('seam')),
          }}
        />
      ))}
      {range(5).map((i) =>
        i === 2 ? (
          <Hl
            key={i}
            cls={hl}
            s={{
              left: `${18 + i * 13}%`,
              top: '48%',
              width: '11%',
              aspectRatio: 1,
              borderRadius: 4,
              border: `2px dashed ${c('accent')}`,
              background: mix('accent', 22),
            }}
          />
        ) : (
          <I
            key={i}
            s={{
              left: `${18 + i * 13}%`,
              top: '48%',
              width: '11%',
              aspectRatio: 1,
              borderRadius: 4,
              background: c('seam-strong'),
            }}
          />
        ),
      )}
    </>
  ),
  companion: (hl) => (
    <>
      {range(5).map((i) => (
        <span key={i}>
          <I
            s={{
              left: '8%',
              top: `${14 + i * 15}%`,
              width: '24%',
              height: '10%',
              borderRadius: 2,
              background: mix('win', 28, c('raised-2')),
            }}
          />
          <I
            s={{
              right: '8%',
              top: `${14 + i * 15}%`,
              width: '24%',
              height: '10%',
              borderRadius: 2,
              background: mix('loss', 28, c('raised-2')),
            }}
          />
        </span>
      ))}
      <Hl
        cls={hl}
        s={{
          left: '38%',
          right: '38%',
          top: '14%',
          bottom: '14%',
          borderRadius: 4,
          border: `1px solid ${c('accent')}`,
          background: mix('accent', 14),
        }}
      />
      <I s={{ left: '42%', right: '42%', top: '22%', height: '6%', borderRadius: 2, background: c('accent') }} />
    </>
  ),
  import: (hl) => (
    <>
      <Hl
        cls={hl}
        s={{ left: '14%', top: '22%', width: '14%', aspectRatio: 1, borderRadius: '50%', background: c('accent') }}
      />
      {range(3).map((i) => (
        <I
          key={`r${i}`}
          s={{
            left: `${14 + i * 5}%`,
            top: '58%',
            width: '4%',
            aspectRatio: 1,
            borderRadius: '50%',
            background: c('seam-strong'),
          }}
        />
      ))}
      <I s={{ left: '38%', top: '44%', width: '16%', height: 2, background: c('fg-faint') }} />
      <I
        s={{
          left: '50%',
          top: '39%',
          width: 0,
          height: 0,
          border: '6px solid transparent',
          borderLeftColor: c('fg-faint'),
        }}
      />
      {range(4).map((i) => (
        <I
          key={i}
          s={{
            left: `${60 + i * 8}%`,
            top: '36%',
            width: '7%',
            aspectRatio: 1,
            borderRadius: 3,
            background: c(i < 2 ? 'accent' : 'seam-strong'),
          }}
        />
      ))}
    </>
  ),
  live: (hl) => (
    <>
      <I
        s={{
          left: '50%',
          top: '50%',
          width: '38%',
          aspectRatio: 1,
          transform: 'translate(-50%,-50%) rotate(45deg)',
          border: `1px solid ${c('seam-strong')}`,
        }}
      />
      <Hl
        cls={cn(hl, 'flex items-center gap-1 rounded-[3px] bg-ground px-1.5 py-0.5')}
        s={{ ...word(9), display: 'flex', left: '8%', top: '12%', color: c('fg') }}
      >
        <span className="size-1.5 rounded-full bg-live" />
        LIVE
      </Hl>
      {range(3).map((i) => (
        <I
          key={i}
          s={{
            right: '8%',
            top: `${22 + i * 18}%`,
            width: '26%',
            height: '10%',
            borderRadius: 2,
            background: c('seam'),
          }}
        />
      ))}
    </>
  ),
  overlay: (hl) => (
    <>
      <I
        s={{
          left: '50%',
          bottom: '12%',
          width: '46%',
          height: '16%',
          transform: 'translateX(-50%)',
          borderRadius: 3,
          background: c('seam'),
        }}
      />
      {range(4).map((i) => (
        <I
          key={i}
          s={{
            left: `${29.5 + i * 10.5}%`,
            bottom: '14%',
            width: '8%',
            height: '12%',
            borderRadius: 2,
            background: c('seam-strong'),
          }}
        />
      ))}
      <Hl
        cls={hl}
        s={{
          left: '28%',
          bottom: '34%',
          width: '11%',
          aspectRatio: 1,
          borderRadius: 3,
          background: c('accent'),
          color: c('accent-ink'),
          ...word(12),
        }}
      >
        Q
      </Hl>
    </>
  ),
  quiet: (hl) => (
    <>
      {range(3).map((i) => (
        <I
          key={i}
          s={{
            right: `${8 + i * 3}%`,
            top: `${14 + i * 10}%`,
            width: '40%',
            height: '16%',
            borderRadius: 4,
            background: c('seam-strong'),
            opacity: 0.6 - i * 0.18,
          }}
        />
      ))}
      <Hl
        cls={hl}
        s={{
          left: '14%',
          bottom: '18%',
          width: '16%',
          aspectRatio: 1,
          borderRadius: '50%',
          border: `2px solid ${c('accent')}`,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <span style={{ width: '30%', height: '38%', borderInline: `3px solid ${c('accent')}` }} />
      </Hl>
      <I s={{ left: '40%', bottom: '24%', width: '44%', height: 4, borderRadius: 2, background: c('seam-strong') }} />
    </>
  ),
  summary: (hl) => (
    <>
      <I
        s={{
          left: '22%',
          right: '22%',
          top: '12%',
          bottom: '12%',
          borderRadius: 4,
          background: c('raised-2'),
          border: `1px solid ${c('seam-strong')}`,
        }}
      />
      <Hl
        cls={hl}
        s={{ ...word(12), display: 'block', left: '28%', top: '22%', letterSpacing: '.06em', color: c('win') }}
      >
        VICTORY
      </Hl>
      <I s={{ left: '28%', top: '46%', width: '24%', height: '6%', borderRadius: 2, background: c('seam-strong') }} />
      {range(5).map((i) => (
        <I
          key={i}
          s={{
            left: `${28 + i * 9}%`,
            bottom: '22%',
            width: '7%',
            aspectRatio: 1,
            borderRadius: 2,
            background: c('seam'),
          }}
        />
      ))}
      <I
        s={{
          right: '28%',
          top: '22%',
          width: '10%',
          aspectRatio: 1,
          borderRadius: '50%',
          background: c('accent'),
          opacity: 0.8,
        }}
      />
    </>
  ),
  queue: (hl) => (
    <>
      {range(5).map((i) => (
        <I
          key={i}
          s={{
            left: `${14 + i * 15}%`,
            top: '16%',
            width: '11%',
            aspectRatio: 1,
            borderRadius: '50%',
            background: c('seam'),
          }}
        />
      ))}
      <Hl
        cls={hl}
        s={{
          left: '30%',
          right: '30%',
          top: '58%',
          height: '18%',
          borderRadius: 3,
          background: c('accent'),
          color: c('accent-ink'),
          ...word(9),
        }}
      >
        PLAY AGAIN
      </Hl>
    </>
  ),
} satisfies Record<string, Scene>

// ─── The section ───

function automations(nav: DesktopNav): AutomationDef[] {
  return [
    {
      id: 'auto-accept',
      moment: 'Queue',
      title: 'Accept ready checks',
      description: 'Accepts 2 seconds after the queue pops. Decline from the toast.',
      acts: true,
      checked: nav.autoAccept,
      onChange: nav.setAutoAccept,
      scene: scenes.accept,
    },
    {
      id: 'auto-hover',
      moment: 'Champ select',
      title: 'Hover picks and bans',
      description: 'Hovers your first free champion for your role. Never locks in.',
      acts: true,
      configure: { kind: 'hover', label: 'Edit picks and bans' },
      checked: nav.autoHover,
      onChange: nav.setAutoHover,
      scene: scenes.hover,
    },
    {
      id: 'auto-open-champ-select',
      moment: 'Champ select',
      title: 'Champ select companion',
      description: 'Opens teams, scout, picks and build when champ select starts.',
      checked: nav.autoOpenChampSelect,
      onChange: nav.setAutoOpenChampSelect,
      scene: scenes.companion,
    },
    {
      id: 'auto-import',
      moment: 'Champ select',
      title: 'Import on lock-in',
      description: 'Imports runes, items and spells for your role when you lock in.',
      configure: { kind: 'import', label: 'Flash key' },
      checked: nav.autoImport,
      onChange: nav.setAutoImport,
      scene: scenes.import,
    },
    {
      id: 'auto-open-live',
      moment: 'In game',
      title: 'Open live game',
      description: 'Opens your live game when it loads, from Home or your profile.',
      checked: nav.autoOpenLive,
      onChange: nav.setAutoOpenLive,
      scene: scenes.live,
    },
    {
      id: 'skill-overlay',
      moment: 'In game',
      title: 'Skill level-up overlay',
      description: 'Shows which ability to level when you have a skill point.',
      note: 'Borderless / Windowed',
      checked: nav.skillOverlay,
      onChange: nav.setSkillOverlay,
      scene: scenes.overlay,
    },
    {
      id: 'quiet',
      moment: 'In game',
      title: 'Quiet in game',
      description: "Holds towerdive's toasts until the game ends.",
      checked: nav.quiet,
      onChange: nav.setQuiet,
      scene: scenes.quiet,
    },
    {
      id: 'auto-open-summary',
      moment: 'After the game',
      title: 'Open game summary',
      description: 'Opens the summary and share card when a game ends.',
      checked: nav.autoOpenSummary,
      onChange: nav.setAutoOpenSummary,
      scene: scenes.summary,
    },
    {
      id: 'auto-requeue',
      moment: 'After the game',
      title: 'Queue again',
      description: 'As party leader, presses Play again in the same queue.',
      acts: true,
      checked: nav.autoRequeue,
      onChange: nav.setAutoRequeue,
      scene: scenes.queue,
    },
  ]
}

/** "5 of 9 on" for the panel header. */
export function automationsOnCount(nav: DesktopNav) {
  const all = automations(nav)
  return `${all.filter((a) => a.checked).length} of ${all.length} on`
}

/** The whole card is the switch's label, so a click anywhere toggles it; Configure is a button, which a label ignores. */
function AutomationCard({
  a,
  popped,
  onToggle,
  onConfigure,
}: {
  a: AutomationDef
  popped: boolean
  onToggle: (on: boolean) => void
  onConfigure: (k: Configure) => void
}) {
  const id = `automation-${a.id}`
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer flex-col overflow-hidden rounded-fc bg-raised-2 seam has-[button[role=switch]:focus-visible]:border-accent"
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative block aspect-[2/1] overflow-hidden bg-raised seam-b transition-[opacity,filter] duration-200',
          !a.checked && 'opacity-40 grayscale-[.85]',
        )}
      >
        {a.scene(cn(popped && 'motion-safe:animate-[fc-pop_500ms_var(--ease-out-expo)]'))}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3">
        <span className="label-caps text-11 text-fg-faint">{a.moment}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-14 leading-tight font-semibold text-fg">
          {a.title}
          {a.note && (
            <span className="rounded-[3px] border border-seam-strong px-1.5 font-label text-11 leading-4 font-semibold tracking-[.06em] text-fg-faint">
              {a.note}
            </span>
          )}
        </span>
        <span id={`${id}-desc`} className="text-12 text-pretty text-fg-sub">
          {a.description}
        </span>
        {a.configure && (
          <Button
            variant="outline"
            size="sm"
            type="button"
            className="mt-2 w-full"
            onClick={() => a.configure && onConfigure(a.configure.kind)}
          >
            {a.configure.label}
          </Button>
        )}
        <span className="mt-auto flex items-center gap-2 pt-2">
          {a.acts && (
            <span className="inline-flex items-center gap-1 text-11 text-fg-faint">
              <MousePointerClick aria-hidden="true" className="size-3" />
              Acts in client
            </span>
          )}
          <span className="flex-1" />
          <Switch id={id} checked={a.checked} label={a.title} onChange={onToggle} describedBy={`${id}-desc`} />
        </span>
      </span>
    </label>
  )
}

/** Settings → Automations: every LCU / game automation as a card, in game-timeline order (1 · 2 md · 3 lg · 4 xl). */
export function AutomationsSection({ nav }: { nav: DesktopNav }) {
  const [popped, setPopped] = useState<string | null>(null)
  const [open, setOpen] = useState<Configure | null>(null)
  const close = (o: boolean) => !o && setOpen(null)
  return (
    <div className="grid gap-3 p-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {automations(nav).map((a) => (
        <AutomationCard
          key={a.id}
          a={a}
          popped={popped === a.id}
          onToggle={(on) => {
            a.onChange(on)
            setPopped(on ? a.id : null)
          }}
          onConfigure={setOpen}
        />
      ))}
      <AppDialog open={open === 'hover'} onOpenChange={close} title="Hover picks and bans" className="max-w-[560px]">
        <HoverEditor lists={nav.hoverLists} setLists={nav.setHoverLists} champions={nav.champions} owned={nav.owned} />
        <DialogDone onDone={() => setOpen(null)} />
      </AppDialog>
      <AppDialog open={open === 'import'} onOpenChange={close} title="Import on lock-in">
        <div className="mb-1.5 text-14 font-semibold text-fg">Flash on</div>
        <Segmented
          label="Flash key"
          value={nav.flashKey}
          onChange={nav.setFlashKey}
          options={[
            { value: 'current', label: 'Keep current' },
            { value: 'D', label: 'D (left)' },
            { value: 'F', label: 'F (right)' },
          ]}
        />
        <p className="mt-3 text-13 text-pretty text-fg-sub">
          Also used by the Import button on champion pages, so it applies with auto-import off too.
        </p>
        <DialogDone onDone={() => setOpen(null)} />
      </AppDialog>
    </div>
  )
}

function DialogDone({ onDone }: { onDone: () => void }) {
  return (
    <div className="mt-4 flex justify-end">
      <Button type="button" onClick={onDone}>
        Done
      </Button>
    </div>
  )
}
