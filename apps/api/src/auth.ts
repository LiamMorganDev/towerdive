// Discord + Google OAuth (arctic, PKCE + state) and the session JWT (jose). SPEC §4, docs/ARCHITECTURE.md.
import { randomBytes } from 'node:crypto'
import type { OAuthProfile } from '@towerdive/db'
import type { AuthProvider } from '@towerdive/shared'
import { Discord, decodeIdToken, Google } from 'arctic'
import { jwtVerify, SignJWT } from 'jose'

export type ProviderProfile = Omit<OAuthProfile, 'provider'>
/** One OAuth provider as the routes use it; tests pass a fake. */
export type OAuthClient = {
  url(state: string, codeVerifier: string): URL
  profile(code: string, codeVerifier: string): Promise<ProviderProfile>
}

export type AuthConfig = {
  /** HS256 key for the session JWT (`AUTH_JWT_SECRET`, 32+ bytes). */
  secret: Uint8Array
  /** Where the web app lives (`WEB_URL`); callbacks redirect back under it. */
  webUrl: string
  /** `COOKIE_DOMAIN` (".towerdive.mayzr.online" in prod); undefined = host-only cookie (dev). */
  cookieDomain?: string | undefined
  /** Secure cookies (prod). */
  secure: boolean
  providers: Partial<Record<AuthProvider, OAuthClient>>
}

/** httpOnly cookie the web app's server reads and forwards as Bearer. */
export const SESSION_COOKIE = 'td_session'
/** Holds state + PKCE verifier between start and callback (api host only). 10 min = the desktop wait. */
export const OAUTH_COOKIE = 'td_oauth'
export const OAUTH_TTL_SEC = 10 * 60
/** Desktop one-time code lifetime (sign-in codes and Connect link codes). */
export const DESKTOP_CODE_MS = 60_000
/** A pending merge offer (Settings → Merge dialog) stays valid this long. */
export const MERGE_TOKEN_MS = 10 * 60_000
/** Cookie lifetime; the sessions row decides real expiry (90-day sliding). */
export const SESSION_COOKIE_SEC = 400 * 86_400

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')

export async function signSession(sid: string, secret: Uint8Array): Promise<string> {
  return new SignJWT({ sid }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().sign(secret)
}

/** The session id in a valid token, else null. */
export async function verifySession(token: string, secret: Uint8Array): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] })
    return typeof payload.sid === 'string' ? payload.sid : null
  } catch {
    return null
  }
}

/** A same-site path to return to after sign-in ("/profile/euw/A-B?x=1"); anything else → "/". */
export function safeReturn(v: string | undefined): string {
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\') || /[\r\n]/.test(v)) return '/'
  return v.length > 500 ? '/' : v
}

/** `path` with `key=value` added (signedIn=<provider> for the toast), dropping old sign-in flags so they never stack. */
export function withFlag(webUrl: string, path: string, key: 'signedIn' | 'authError', value = '1'): string {
  const u = new URL(path, webUrl)
  u.searchParams.delete('signedIn')
  u.searchParams.delete('authError')
  u.searchParams.set(key, value)
  return u.toString()
}

type DiscordUser = {
  id: string
  username: string
  global_name?: string | null
  avatar?: string | null
  email?: string | null
  verified?: boolean
}

/** Real providers from env; a provider without both id and secret is left out (its start route 404s). */
export function oauthClients(env: {
  publicApiUrl: string
  discord?: { id: string; secret: string } | undefined
  google?: { id: string; secret: string } | undefined
}): Partial<Record<AuthProvider, OAuthClient>> {
  const out: Partial<Record<AuthProvider, OAuthClient>> = {}
  const cb = (p: AuthProvider) => `${env.publicApiUrl.replace(/\/$/, '')}/auth/${p}/callback`
  if (env.discord) {
    const d = new Discord(env.discord.id, env.discord.secret, cb('discord'))
    out.discord = {
      url: (state, verifier) => d.createAuthorizationURL(state, verifier, ['identify', 'email']),
      profile: async (code, verifier) => {
        const tokens = await d.validateAuthorizationCode(code, verifier)
        const res = await fetch('https://discord.com/api/users/@me', {
          headers: { Authorization: `Bearer ${tokens.accessToken()}` },
        })
        if (!res.ok) throw new Error(`discord /users/@me ${res.status}`)
        const u = (await res.json()) as DiscordUser
        return {
          providerUserId: u.id,
          email: u.email ?? null,
          emailVerified: u.verified === true,
          displayName: u.global_name || u.username,
          avatarUrl: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : null,
        }
      },
    }
  }
  if (env.google) {
    const g = new Google(env.google.id, env.google.secret, cb('google'))
    out.google = {
      url: (state, verifier) => g.createAuthorizationURL(state, verifier, ['openid', 'email', 'profile']),
      profile: async (code, verifier) => {
        const tokens = await g.validateAuthorizationCode(code, verifier)
        const c = decodeIdToken(tokens.idToken()) as {
          sub: string
          email?: string
          email_verified?: boolean
          name?: string
          picture?: string
        }
        return {
          providerUserId: c.sub,
          email: c.email ?? null,
          emailVerified: c.email_verified === true,
          displayName: c.name || c.email?.split('@')[0] || 'Player',
          avatarUrl: c.picture ?? null,
        }
      },
    }
  }
  return out
}

/** Single-use values with a lifetime, by key. In memory: one api instance; a restart only costs a retry. */
export function oneTime<T>(ttlMs: number, now: () => number = Date.now) {
  const items = new Map<string, { value: T; expires: number }>()
  const sweep = () => {
    for (const [k, v] of items) if (v.expires <= now()) items.delete(k)
  }
  return {
    put(key: string, value: T) {
      sweep()
      items.set(key, { value, expires: now() + ttlMs })
    },
    /** Stores `value` under a new random key and returns the key. */
    issue(value: T): string {
      const key = randomToken()
      this.put(key, value)
      return key
    },
    peek(key: string): T | null {
      const v = items.get(key)
      return v && v.expires > now() ? v.value : null
    },
    take(key: string): T | null {
      const v = this.peek(key)
      items.delete(key)
      return v
    },
  }
}

/** Single-use desktop codes (60 s): code → session token. */
export const desktopCodes = (now: () => number = Date.now) => oneTime<string>(DESKTOP_CODE_MS, now)
