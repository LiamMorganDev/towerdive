export type PwaPlatform = 'ios' | 'android' | 'desktop'

/** Detects mobile OS for PWA install UX (iPadOS reports Macintosh + touch points). */
export function detectPwaPlatform(userAgent: string, maxTouchPoints = 0): PwaPlatform {
  if (/iPad|iPhone|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) {
    return 'ios'
  }
  if (/Android/i.test(userAgent)) return 'android'
  return 'desktop'
}

/** True on iOS Safari (excludes Chrome/Firefox/Edge/Opera on iOS). */
export function isIosSafari(userAgent: string, maxTouchPoints = 0): boolean {
  return (
    detectPwaPlatform(userAgent, maxTouchPoints) === 'ios' &&
    /Safari/i.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(userAgent)
  )
}

type StandaloneEnv = {
  matchMedia?: ((query: string) => { matches: boolean }) | undefined
  navigator?: { standalone?: boolean | undefined } | undefined
}

/** True when launched from an installed home-screen / desktop PWA window. */
export function isStandaloneMode(win?: StandaloneEnv): boolean {
  if (!win) return false
  if (win.navigator?.standalone === true) return true
  try {
    return win.matchMedia?.('(display-mode: standalone)').matches === true
  } catch {
    return false
  }
}

export function canNativeShare(nav?: { share?: unknown }): boolean {
  return typeof nav?.share === 'function'
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

/** Uses the native Web Share sheet where available, falling back to copying the URL. */
export async function sharePage(data: {
  title: string
  text?: string | undefined
  url?: string | undefined
}): Promise<ShareResult> {
  const url = data.url ?? (typeof window !== 'undefined' ? window.location.href : '')
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const payload: ShareData = { title: data.title, url }
      if (data.text !== undefined) payload.text = data.text
      await navigator.share(payload)
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // Fall through to clipboard copy if native share failed unexpectedly.
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && url) {
    try {
      await navigator.clipboard.writeText(url)
      return 'copied'
    } catch {
      return 'failed'
    }
  }
  return 'failed'
}
