import { describe, expect, it } from 'vitest'
import { resolveDownloadAppMode } from './download-app.tsx'

describe('resolveDownloadAppMode', () => {
  it('hides inside the desktop app', () => {
    expect(resolveDownloadAppMode('desktop', null)).toBe('hidden')
    expect(resolveDownloadAppMode('desktop', { platform: 'desktop', canInstall: true })).toBe('hidden')
  })

  it('offers PWA install on mobile OS when installable, else hides', () => {
    expect(resolveDownloadAppMode('web', { platform: 'ios', canInstall: true })).toBe('pwa')
    expect(resolveDownloadAppMode('web', { platform: 'ios', canInstall: false })).toBe('hidden')
    expect(resolveDownloadAppMode('web', { platform: 'android', canInstall: true })).toBe('pwa')
    expect(resolveDownloadAppMode('web', { platform: 'android', canInstall: false })).toBe('hidden')
  })

  it('uses desktop-only on desktop web when PWA is not installable (and during SSR)', () => {
    expect(resolveDownloadAppMode('web', null)).toBe('desktop-only')
    expect(resolveDownloadAppMode('web', { platform: 'desktop', canInstall: false })).toBe('desktop-only')
  })

  it('uses desktop-or-pwa on desktop web when PWA is installable', () => {
    expect(resolveDownloadAppMode('web', { platform: 'desktop', canInstall: true })).toBe('desktop-or-pwa')
  })
})
