import { describe, expect, it, vi } from 'vitest'
import { canNativeShare, detectPwaPlatform, isIosSafari, isStandaloneMode, sharePage } from './pwa.ts'

describe('detectPwaPlatform', () => {
  it('detects iPhone and iPod as ios', () => {
    expect(
      detectPwaPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('ios')
  })

  it('detects iPadOS desktop-class UA via maxTouchPoints', () => {
    expect(
      detectPwaPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        5,
      ),
    ).toBe('ios')
    expect(
      detectPwaPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        0,
      ),
    ).toBe('desktop')
  })

  it('detects Android', () => {
    expect(
      detectPwaPlatform(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('android')
  })

  it('defaults to desktop', () => {
    expect(
      detectPwaPlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      ),
    ).toBe('desktop')
  })
})

describe('isIosSafari', () => {
  it('returns true for iOS Safari and false for Chrome/Firefox on iOS', () => {
    expect(
      isIosSafari(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(true)
    expect(
      isIosSafari(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(false)
    expect(
      isIosSafari(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15',
      ),
    ).toBe(false)
  })
})

describe('isStandaloneMode', () => {
  it('detects iOS navigator.standalone', () => {
    expect(isStandaloneMode({ navigator: { standalone: true } })).toBe(true)
  })

  it('detects CSS display-mode: standalone', () => {
    expect(isStandaloneMode({ matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }) })).toBe(true)
    expect(isStandaloneMode({ matchMedia: () => ({ matches: false }) })).toBe(false)
  })

  it('returns false when env is missing', () => {
    expect(isStandaloneMode(undefined)).toBe(false)
  })
})

describe('canNativeShare & sharePage', () => {
  it('detects navigator.share support', () => {
    expect(canNativeShare({ share: () => Promise.resolve() })).toBe(true)
    expect(canNativeShare({})).toBe(false)
  })

  it('uses navigator.share when available and ignores user cancel', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share })
    expect(await sharePage({ title: 'Ahri · towerdive', url: 'https://towerdive.gg/champions/Ahri' })).toBe('shared')
    expect(share).toHaveBeenCalledWith({
      title: 'Ahri · towerdive',
      url: 'https://towerdive.gg/champions/Ahri',
    })

    const abort = new DOMException('Cancelled', 'AbortError')
    share.mockRejectedValueOnce(abort)
    expect(await sharePage({ title: 'Ahri · towerdive', url: 'https://towerdive.gg/champions/Ahri' })).toBe('cancelled')
    vi.unstubAllGlobals()
  })

  it('falls back to clipboard when navigator.share is absent', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await sharePage({ title: 'Ahri · towerdive', url: 'https://towerdive.gg/champions/Ahri' })).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('https://towerdive.gg/champions/Ahri')
    vi.unstubAllGlobals()
  })
})
