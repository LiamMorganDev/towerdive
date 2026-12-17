import { type AuditRow, siteBannerSchema, siteMaintenanceSchema } from '@towerdive/shared'
import type { ReactNode } from 'react'
import { plural } from './format.ts'

const SIGN_IN_LABEL: Record<string, string> = {
  open: 'Open',
  existing: 'Existing accounts only',
  closed: 'Closed',
}
const SOURCE_NAME: Record<string, string> = {
  ugg: 'u.gg',
  opgg: 'op.gg',
  blitz: 'Blitz',
  lolalytics: 'lolalytics',
  deeplol: 'deeplol',
  xdx: 'xdx.gg',
}
export const sourceName = (id: string) => SOURCE_NAME[id] ?? id

const b = (t: ReactNode) => <b className="font-semibold text-fg">{t}</b>
const quote = (t: string) => (t ? `"${t}"` : '(empty)')
const rec = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {})

/** The admin's name as the log shows it ("You" for the viewer). */
export const whoOf = (row: AuditRow, selfId: string | undefined) =>
  row.adminId === selfId ? 'You' : (row.adminName ?? 'A removed admin')

/** One audit row as a sentence (without the actor) plus an optional old → new line (decision 17). */
export function describe(row: AuditRow): { text: ReactNode; detail?: string | undefined } {
  const d = row.details
  const target = b(row.targetLabel)
  const undo = d.undo
  switch (row.action) {
    case 'user.sign_out':
      return {
        text: <>signed out {target} on all devices</>,
        ...(d.count != null && { detail: plural(d.count, 'session') }),
      }
    case 'user.sign_out_session':
      return {
        text: <>signed out one of {target}'s sessions</>,
        ...(typeof d.old === 'string' && { detail: d.old === 'desktop' ? 'Desktop app' : 'Web' }),
      }
    case 'user.unlink':
      return { text: <>unlinked a Riot account from {target}</>, ...(typeof d.old === 'string' && { detail: d.old }) }
    case 'user.delete':
      return { text: <>deleted {target}</> }
    case 'user.merge':
      return { text: <>merged {target} into their account</> }
    case 'user.clear_bio':
      return { text: <>cleared the bio of {target}</>, ...(typeof d.old === 'string' && { detail: quote(d.old) }) }
    case 'queue.run':
      return { text: <>ran the {target} queue now</> }
    case 'queue.retry_failed':
      return {
        text: <>retried failed jobs on the {target} queue</>,
        ...(d.count != null && { detail: plural(d.count, 'job') }),
      }
    case 'queue.clear_failed':
      return {
        text: <>cleared failed jobs on the {target} queue</>,
        ...(d.count != null && { detail: plural(d.count, 'job') }),
      }
    case 'settings.banner': {
      const o = siteBannerSchema.safeParse(d.old)
      const n = siteBannerSchema.safeParse(d.new)
      if (undo) return { text: <>undid the {b('banner')} change</> }
      if (o.success && n.success) {
        if (o.data.on !== n.data.on)
          return {
            text: (
              <>
                turned the {b('banner')} {n.data.on ? 'on' : 'off'}
              </>
            ),
            detail: n.data.text ? quote(n.data.text) : undefined,
          }
        if (o.data.text !== n.data.text)
          return { text: <>changed the {b('banner')} text</>, detail: `${quote(o.data.text)} → ${quote(n.data.text)}` }
        return {
          text: <>changed the {b('banner')}</>,
          detail: o.data.tone !== n.data.tone ? `${o.data.tone} → ${n.data.tone}` : 'Link changed',
        }
      }
      return { text: <>changed the {b('banner')}</> }
    }
    case 'settings.maintenance': {
      const o = siteMaintenanceSchema.safeParse(d.old)
      const n = siteMaintenanceSchema.safeParse(d.new)
      if (undo) return { text: <>undid the {b('maintenance')} change</> }
      if (o.success && n.success) {
        if (o.data.on !== n.data.on)
          return {
            text: (
              <>
                turned {b('maintenance mode')} {n.data.on ? 'on' : 'off'}
              </>
            ),
            detail: n.data.message ? quote(n.data.message) : undefined,
          }
        return {
          text: <>changed the {b('maintenance')} message</>,
          detail: `${quote(o.data.message)} → ${quote(n.data.message)}`,
        }
      }
      return { text: <>changed {b('maintenance mode')}</> }
    }
    case 'settings.sign_ins': {
      if (undo) return { text: <>undid the {b('sign-ins')} change</> }
      const o = SIGN_IN_LABEL[String(d.old)] ?? String(d.old ?? '')
      const n = SIGN_IN_LABEL[String(d.new)] ?? String(d.new ?? '')
      return { text: <>changed {b('sign-ins')}</>, detail: `${o} → ${n}` }
    }
    case 'settings.sources': {
      if (undo) return { text: <>undid the {b('sources')} change</> }
      const o = rec(d.old)
      const n = rec(d.new)
      const changed = Object.keys(n).filter((k) => o[k] !== n[k])
      const first = changed[0]
      if (changed.length === 1 && first)
        return {
          text: (
            <>
              turned {n[first] ? 'on' : 'off'} source {b(sourceName(first))}
            </>
          ),
          detail: n[first] ? 'off → on' : 'on → off',
        }
      return { text: <>changed {b('sources')}</>, detail: changed.map(sourceName).join(', ') || undefined }
    }
    case 'squad.rename':
      return {
        text: <>renamed squad {target}</>,
        ...(typeof d.old === 'string' && typeof d.new === 'string' && { detail: `${quote(d.old)} → ${quote(d.new)}` }),
      }
    case 'squad.transfer':
      return {
        text: <>transferred squad {target}</>,
        ...(typeof d.old === 'string' && typeof d.new === 'string' && { detail: `${d.old} → ${d.new}` }),
      }
    case 'squad.add_member':
      return typeof d.new === 'string'
        ? {
            text: (
              <>
                added {b(d.new)} to {target}
              </>
            ),
          }
        : { text: <>added a member to {target}</> }
    case 'squad.remove_member':
      return typeof d.old === 'string'
        ? {
            text: (
              <>
                removed {b(d.old)} from {target}
              </>
            ),
          }
        : { text: <>removed a member from {target}</> }
    case 'squad.delete':
      return {
        text: <>deleted squad {target}</>,
        ...(typeof d.old === 'string' && { detail: `/squad/${d.old}` }),
      }
    case 'profile.full_refresh':
      return { text: <>fully refreshed the profile {target}</>, detail: row.targetId.split('/')[0] }
    case 'crawler.pause':
      return { text: <>paused crawling {target}</> }
    case 'crawler.resume':
      return { text: <>resumed crawling {target}</> }
    case 'crawler.sync':
      return { text: <>started a ladder sync for {target}</> }
    case 'crawler.retry_failed':
      return {
        text: <>retried failed crawl jobs on {target}</>,
        ...(d.count != null && { detail: plural(d.count, 'job') }),
      }
  }
}
