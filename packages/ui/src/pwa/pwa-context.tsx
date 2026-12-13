import { Check, PlusSquare, Share, Smartphone } from 'lucide-react'
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { showToast } from '../components/toast.tsx'
import { detectPwaPlatform, isIosSafari, isStandaloneMode, type PwaPlatform } from './pwa.ts'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'ios-guide' | 'unavailable'

export type PwaContextValue = {
  /** Running inside an installed PWA window (iOS or Android/desktop standalone). */
  standalone: boolean
  /** True once installed during this session (or already standalone). */
  installed: boolean
  platform: PwaPlatform
  iosSafari: boolean
  /** Native Chromium install prompt is ready to trigger. */
  canPrompt: boolean
  /** True when we can offer an install action (native prompt or iOS Add to Home Screen guide). */
  canInstall: boolean
  /** Triggers native install prompt on Android/Chromium, or opens the iOS install guide on iOS. */
  install: () => Promise<InstallOutcome>
  openIosGuide: () => void
}

const PwaContext = createContext<PwaContextValue | null>(null)

export function usePwa(): PwaContextValue | null {
  return use(PwaContext)
}

const UPDATE_CHECK_MS = 30 * 60_000

/** Registers `/sw.js` and surfaces a reload toast whenever a new worker is waiting. */
export function registerServiceWorker(): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return () => {}

  let reloading = false
  let lastCheck = Date.now()
  let reg: ServiceWorkerRegistration | undefined

  const notifyUpdate = (waiting: ServiceWorker) => {
    showToast({
      id: 'pwa-update',
      title: 'Update available',
      meta: 'Reload to get the latest version of towerdive.',
      actions: [
        {
          label: 'Reload',
          onClick: () => waiting.postMessage({ type: 'SKIP_WAITING' }),
        },
      ],
    })
  }

  const onControllerChange = () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  }

  const onVisibility = () => {
    if (document.visibilityState !== 'visible' || !reg) return
    if (Date.now() - lastCheck < UPDATE_CHECK_MS) return
    lastCheck = Date.now()
    void reg.update().catch(() => {})
  }

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
  document.addEventListener('visibilitychange', onVisibility)

  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      reg = registration
      if (registration.waiting && navigator.serviceWorker.controller) {
        notifyUpdate(registration.waiting)
      }
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing
        if (!worker) return
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            notifyUpdate(worker)
          }
        })
      })
    })
    .catch(() => {
      // Service worker registration can fail in private browsing or restricted contexts; fail silently.
    })

  return () => {
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

/** Provides PWA install state + iOS guide dialog for the web app. Never mounted in the desktop app. */
export function PwaProvider({ children }: { children: ReactNode }) {
  const [standalone, setStandalone] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [platform, setPlatform] = useState<PwaPlatform>('desktop')
  const [iosSafari, setIosSafari] = useState(false)
  const [canPrompt, setCanPrompt] = useState(false)
  const [iosGuideOpen, setIosGuideOpen] = useState(false)
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null)

  useEffect(() => {
    const ua = navigator.userAgent
    const touch = navigator.maxTouchPoints ?? 0
    setPlatform(detectPwaPlatform(ua, touch))
    setIosSafari(isIosSafari(ua, touch))

    const syncStandalone = () => {
      const mode = isStandaloneMode(window as Parameters<typeof isStandaloneMode>[0])
      setStandalone(mode)
      if (mode) setInstalled(true)
    }
    syncStandalone()

    const mq = window.matchMedia?.('(display-mode: standalone)')
    mq?.addEventListener?.('change', syncStandalone)

    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      promptRef.current = e as BeforeInstallPromptEvent
      setCanPrompt(true)
    }

    const onInstalled = () => {
      promptRef.current = null
      setCanPrompt(false)
      setInstalled(true)
      showToast({ id: 'pwa-installed', title: 'towerdive installed', meta: 'Added to your device.' })
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)

    const stopSw = registerServiceWorker()

    return () => {
      mq?.removeEventListener?.('change', syncStandalone)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
      stopSw()
    }
  }, [])

  const openIosGuide = useCallback(() => setIosGuideOpen(true), [])

  const install = useCallback(async (): Promise<InstallOutcome> => {
    if (promptRef.current) {
      const ev = promptRef.current
      promptRef.current = null
      setCanPrompt(false)
      await ev.prompt()
      const { outcome } = await ev.userChoice
      if (outcome === 'accepted') setInstalled(true)
      return outcome
    }
    if (platform === 'ios') {
      setIosGuideOpen(true)
      return 'ios-guide'
    }
    return 'unavailable'
  }, [platform])

  const value = useMemo<PwaContextValue>(
    () => ({
      standalone,
      installed,
      platform,
      iosSafari,
      canPrompt,
      canInstall: !standalone && !installed && (canPrompt || platform === 'ios'),
      install,
      openIosGuide,
    }),
    [standalone, installed, platform, iosSafari, canPrompt, install, openIosGuide],
  )

  return (
    <PwaContext value={value}>
      {children}
      <IosInstallDialog open={iosGuideOpen} onOpenChange={setIosGuideOpen} iosSafari={iosSafari} />
    </PwaContext>
  )
}

function IosInstallDialog({
  open,
  onOpenChange,
  iosSafari,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  iosSafari: boolean
}) {
  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Install towerdive"
      description="Add towerdive to your home screen for full-screen launch and offline access to recent pages."
    >
      <ol className="grid gap-3 text-14 text-fg">
        <li className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-fc bg-raised-2 text-accent seam">
            <Share aria-hidden="true" className="size-4" />
          </span>
          <span className="pt-1">
            Tap the <strong className="font-semibold">Share</strong> button in{' '}
            {iosSafari ? "Safari's toolbar" : 'your browser toolbar'}.
          </span>
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-fc bg-raised-2 text-accent seam">
            <PlusSquare aria-hidden="true" className="size-4" />
          </span>
          <span className="pt-1">
            Scroll down and tap <strong className="font-semibold">Add to Home Screen</strong>.
          </span>
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-fc bg-raised-2 text-accent seam">
            <Check aria-hidden="true" className="size-4" />
          </span>
          <span className="pt-1">
            Tap <strong className="font-semibold">Add</strong> in the top-right corner.
          </span>
        </li>
      </ol>
      {!iosSafari && (
        <p className="mt-4 flex items-center gap-2 rounded-fc bg-raised-2 px-3 py-2 text-12 text-fg-sub seam">
          <Smartphone aria-hidden="true" className="size-4 shrink-0 text-fg-faint" />
          If you don&rsquo;t see Add to Home Screen, open this page in Safari.
        </p>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      </div>
    </AppDialog>
  )
}
