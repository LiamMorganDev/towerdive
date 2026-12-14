import type { MyAccount } from '../lib/my-account.ts'
import { profileHref } from './avatar.tsx'

// A sign-in started on Home lands on My profile once towerdive knows who you are (SPEC §3.0 Home). The web knows from
// the return path (`/`); the desktop sign-in leaves for the system browser, so Home leaves this flag for its callback.
const KEY = 'towerdive:signInFromHome'

/** Set by the sign-in menu: on for Home's, off for every other start (so a stale flag never redirects). */
export function markHomeSignIn(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEY, '1')
    else sessionStorage.removeItem(KEY)
  } catch {}
}

/** Reads and clears the flag (desktop sign-in callback). */
export function takeHomeSignIn(): boolean {
  try {
    const on = sessionStorage.getItem(KEY) === '1'
    sessionStorage.removeItem(KEY)
    return on
  } catch {
    return false
  }
}

/** Where to go after a sign-in: My profile when it started on Home and towerdive knows "me"; else stay (null). */
export const profileAfterSignIn = ({ fromHome, me }: { fromHome: boolean; me: MyAccount | null }) =>
  fromHome && me ? profileHref(me.platform, me.riotId) : null
