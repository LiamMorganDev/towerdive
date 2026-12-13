;(() => {
  // ─── Brand & Icon SVGs (exact geometry from DESIGN.md & brand.tsx) ───
  const TOWER_MARK = (w, h, extraClass = '') =>
    `<svg viewBox="0 0 245 345" width="${w}" height="${h}" class="tower-mark${extraClass ? ` ${extraClass}` : ''}" style="color:var(--fc-accent);flex:0 0 auto" aria-hidden="true">` +
    `<g fill="currentColor">` +
    `<path d="M11 0 H58 V35 H91 V0 H139 V35 H169 V0 H216 V62 L191 86 H36 L11 62 Z"/>` +
    `<path d="M38 100 H187 L214 264 L245 244 L220 345 L157 287 L187 280 L32 131 Z"/>` +
    `<path d="M28 155 L152 300 H0 Z"/>` +
    `</g></svg>`

  const ICON = {
    min: `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 6h8"/></svg>`,
    close: `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>`,
    check: `<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6.5l2.5 2.5L10 3"/></svg>`,
    folder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>`,
    chev: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    play: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l15 8-15 8V4z"/></svg>`,
    refresh: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  }

  // ─── Stage Definitions (Pick 5A) ───
  const STAGES = {
    install: [
      { label: 'Unpacking towerdive.exe', start: 0, end: 45 },
      { label: 'Registering towerdive:// sign-in link', start: 45, end: 68 },
      { label: 'Creating shortcuts & startup entry', start: 68, end: 88 },
      { label: 'Registering in Installed Apps', start: 88, end: 100 },
    ],
    repair: [
      { label: 'Unpacking towerdive.exe', start: 0, end: 45 },
      { label: 'Repairing towerdive:// sign-in link', start: 45, end: 68 },
      { label: 'Refreshing shortcuts & startup entry', start: 68, end: 88 },
      { label: 'Updating Installed Apps entry', start: 88, end: 100 },
    ],
    uninstall: [
      { label: 'Stopping running towerdive instances', start: 0, end: 25 },
      { label: 'Removing shortcuts & startup entry', start: 25, end: 55 },
      { label: 'Unregistering towerdive:// & Installed Apps', start: 55, end: 80 },
      { label: 'Removing application files', start: 80, end: 100 },
    ],
  }

  // ─── Application State ───
  const state = {
    mode: 'install', // install | manage | uninstall | updater
    screen: 'welcome', // welcome | options | modify | installing | done | manage | error | updater
    version: '0.3.0',
    installedVersion: null,
    footprintMb: 48,
    installDir: 'C:\\Users\\Player\\AppData\\Local\\towerdive',
    startWithWindows: true,
    desktopShortcut: true,
    launchOnFinish: true,
    removeUserData: false,
    league: { found: false, path: null },
    pathError: null,
    operation: 'install', // install | repair | modify | uninstall | update
    doneKind: 'install', // install | repair | modify | uninstall
    progressPct: 0,
    progressStageIndex: null,
    progressMessage: '',
    modal: null, // null | "uninstall" | "cancel"
    cancelling: false,
    busy: false,
    detailsOpen: false,
    previewScreen: null,
    error: null,
    lastAnnouncedStage: '',
    modalTriggerSelector: null,
  }

  let leaguePollTimer = null
  let validateTimer = null
  let validateSeq = 0
  let copyResetTimer = null
  let mockAnimTimer = null

  // ─── Helpers ───
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  function announce(message) {
    const el = document.getElementById('liveAnnouncer')
    if (!el || !message) return
    el.textContent = ''
    requestAnimationFrame(() => {
      el.textContent = message
    })
  }

  function formatVersion(v) {
    const clean = String(v || '0.3.0').replace(/^v/i, '')
    return `v${clean}`
  }

  function rawVersion(v) {
    return String(v || '0.3.0').replace(/^v/i, '')
  }

  function getStages() {
    if (state.operation === 'uninstall') {
      return STAGES.uninstall.map((s, idx) =>
        idx === 3 && state.removeUserData ? { ...s, label: 'Removing app files & local data' } : s,
      )
    }
    return STAGES[state.operation] || STAGES.install
  }

  function getStageStatus(stages, idx) {
    if (typeof state.progressStageIndex === 'number') {
      if (state.progressPct >= 100 || idx < state.progressStageIndex) return 'done'
      if (idx === state.progressStageIndex) return 'active'
      return 'pending'
    }
    const stage = stages[idx]
    if (state.progressPct >= stage.end) return 'done'
    if (state.progressPct >= stage.start && state.progressPct < stage.end) return 'active'
    return 'pending'
  }

  // ─── Client-side Windows Folder Path Validation ───
  function validatePathLocally(rawPath) {
    const p = String(rawPath || '').trim()
    if (!p) {
      return 'Choose an install folder to continue.'
    }
    if (/^\\\\/.test(p) || !/^[a-zA-Z]:\\/.test(p)) {
      return 'Use a local folder path like C:\\Users\\You\\AppData\\Local\\towerdive.'
    }
    const rest = p.slice(3)
    if (!rest || /^\\+$/.test(rest)) {
      return 'Pick a subfolder instead of the root of a drive.'
    }
    if (/[<>:"|?*]/.test(rest) || [...rest].some((ch) => ch.charCodeAt(0) < 32)) {
      return "That path contains characters Windows doesn't allow."
    }
    if (/(^|\\)\.\.(\\|$)/.test(rest)) {
      return "Remove '..' segments from the install folder path."
    }
    if (/[ .](\\|$)|[ .]$/.test(rest)) {
      return "Folder names can't end with a space or period."
    }
    if (/^[a-zA-Z]:\\(windows|program files|program files \(x86\)|programdata)(\\|$)/i.test(p)) {
      return 'Pick a per-user folder — this location needs administrator permissions.'
    }
    if (p.length > 210) {
      return 'That folder path is too long for Windows. Pick a shorter folder.'
    }
    return null
  }

  // ─── IPC Bridge + Standalone Browser Preview Mock ───
  const hasNativeIpc = typeof window.ipc !== 'undefined' && typeof window.ipc.postMessage === 'function'
  let ipcSeq = 1
  const ipcPending = new Map()

  window.__tdReply = function onTdReply(id, res) {
    const entry = ipcPending.get(id)
    if (!entry) return
    ipcPending.delete(id)
    if (entry.timer) clearTimeout(entry.timer)
    if (res && typeof res === 'object' && typeof res.ok === 'boolean') {
      if (res.ok) entry.resolve(res.data)
      else entry.reject(new Error(res.error || 'Installer command failed'))
      return
    }
    if (res && typeof res === 'object' && typeof res.error === 'string' && res.error) {
      entry.reject(new Error(res.error))
      return
    }
    entry.resolve(res)
  }

  window.__tdEvent = function onTdEvent(event, data) {
    handleBackendEvent(event, data || {})
  }

  function ipc(cmd, payload = {}) {
    if (!hasNativeIpc) {
      return mockIpc(cmd, payload)
    }
    return new Promise((resolve, reject) => {
      const id = ipcSeq++
      const noTimeout = cmd === 'pick_folder'
      const timer = noTimeout
        ? null
        : setTimeout(() => {
            if (ipcPending.has(id)) {
              ipcPending.delete(id)
              reject(new Error(`IPC timeout: ${cmd}`))
            }
          }, 30000)
      ipcPending.set(id, { resolve, reject, timer })
      try {
        window.ipc.postMessage(JSON.stringify({ id, cmd, payload }))
      } catch (err) {
        ipcPending.delete(id)
        if (timer) clearTimeout(timer)
        reject(err)
      }
    })
  }

  // ─── Standalone Browser Preview Mock Adapter ───
  const previewParams = new URLSearchParams(window.location.search)

  function getPreviewConfig() {
    const preview = (previewParams.get('preview') || 'welcome').toLowerCase()
    const leagueParam = previewParams.get('league')
    const leagueFound = leagueParam === null ? true : leagueParam !== '0' && leagueParam !== 'false'
    const reducedMotion = previewParams.get('reducedMotion') === '1' || previewParams.get('reducedMotion') === 'true'
    const invalidPath = previewParams.get('invalidPath') === '1'
    const pctParam = Number(previewParams.get('pct'))
    const opParam = previewParams.get('op') || ''
    const cancelModal = previewParams.get('cancelModal') === '1'
    const detailsOpen = previewParams.get('details') === 'open'
    const animate = previewParams.get('animate') === '1'
    return { preview, leagueFound, reducedMotion, invalidPath, pctParam, opParam, cancelModal, detailsOpen, animate }
  }

  function runMockProgress(operation) {
    if (mockAnimTimer) clearInterval(mockAnimTimer)
    let pct = 8
    handleBackendEvent('progress', { pct, operation })
    mockAnimTimer = setInterval(() => {
      pct = Math.min(100, pct + 14)
      handleBackendEvent('progress', { pct, operation })
      if (pct >= 100) {
        clearInterval(mockAnimTimer)
        mockAnimTimer = null
        setTimeout(() => {
          handleBackendEvent('complete', {
            operation,
            version: state.version,
            installDir: state.installDir,
            startWithWindows: state.startWithWindows,
            desktopShortcut: state.desktopShortcut,
          })
        }, 280)
      }
    }, 320)
  }

  async function mockIpc(cmd, payload) {
    const cfg = getPreviewConfig()
    switch (cmd) {
      case 'get_state': {
        const modeMap = {
          welcome: 'install',
          options: 'install',
          installing: 'install',
          done: 'install',
          error: 'install',
          manage: 'manage',
          modify: 'manage',
          uninstall: 'uninstall',
          updater: 'updater',
        }
        return {
          mode: modeMap[cfg.preview] || 'install',
          version: '0.3.0',
          installedVersion: cfg.preview === 'updater' ? '0.2.1' : '0.3.0',
          defaultInstallDir: 'C:\\Users\\Liam\\AppData\\Local\\towerdive',
          installDir: cfg.invalidPath ? 'C:\\Program Files\\towerdive' : 'C:\\Users\\Liam\\AppData\\Local\\towerdive',
          footprintMb: 48,
          startWithWindows: true,
          desktopShortcut: true,
          league: {
            found: cfg.leagueFound,
            path: cfg.leagueFound ? 'C:\\Riot Games\\League of Legends' : null,
          },
        }
      }
      case 'detect_league':
        return {
          found: state.league.found,
          path: state.league.found ? state.league.path || 'C:\\Riot Games\\League of Legends' : null,
        }
      case 'pick_folder': {
        const next = state.installDir.includes('Programs')
          ? 'C:\\Users\\Liam\\AppData\\Local\\towerdive'
          : 'C:\\Users\\Liam\\AppData\\Local\\Programs\\towerdive'
        return { path: next }
      }
      case 'validate_path': {
        const reason = validatePathLocally(payload.path)
        return { valid: !reason, reason }
      }
      case 'start_install': {
        const op = payload.repair ? 'repair' : 'install'
        runMockProgress(op)
        return { started: true }
      }
      case 'cancel_install': {
        if (mockAnimTimer) {
          clearInterval(mockAnimTimer)
          mockAnimTimer = null
        }
        setTimeout(() => handleBackendEvent('cancelled', { rolledBack: true }), 180)
        return { cancelling: true }
      }
      case 'save_options': {
        setTimeout(() => {
          handleBackendEvent('complete', {
            operation: 'modify',
            version: state.version,
            installDir: state.installDir,
            startWithWindows: payload.startWithWindows,
            desktopShortcut: payload.desktopShortcut,
          })
        }, 160)
        return { saved: true }
      }
      case 'start_uninstall': {
        runMockProgress('uninstall')
        return { started: true }
      }
      case 'launch_app':
        return { launched: true }
      case 'window_drag':
      case 'window_minimize':
      case 'window_close':
        return { ok: true }
      default:
        return {}
    }
  }

  // ─── Normalize State from Rust Backend (camelCase or snake_case) ───
  function hydrateFromState(raw) {
    if (!raw || typeof raw !== 'object') return
    if (raw.mode) state.mode = String(raw.mode).toLowerCase()
    if (raw.version) state.version = rawVersion(raw.version)
    const installedVer = raw.installedVersion ?? raw.installed_version
    if (installedVer) state.installedVersion = rawVersion(installedVer)
    const footprint = raw.footprintMb ?? raw.footprint_mb ?? raw.estimatedMb ?? raw.estimated_mb
    if (typeof footprint === 'number' && footprint > 0) state.footprintMb = Math.round(footprint)
    const dir = raw.installDir ?? raw.install_dir ?? raw.defaultInstallDir ?? raw.default_install_dir
    if (dir) state.installDir = String(dir)
    const startWin = raw.startWithWindows ?? raw.start_with_windows
    if (typeof startWin === 'boolean') state.startWithWindows = startWin
    const deskShort = raw.desktopShortcut ?? raw.desktop_shortcut
    if (typeof deskShort === 'boolean') state.desktopShortcut = deskShort
    if (raw.preview) state.previewScreen = String(raw.preview).toLowerCase()
    if (raw.error && typeof raw.error === 'object') {
      state.error = {
        operation: raw.error.operation || 'install',
        title: raw.error.title || defaultErrorTitle(raw.error.operation || 'install'),
        message: raw.error.message || defaultErrorMessage(raw.error.operation || 'install'),
        detail: raw.error.details || raw.error.detail || '',
        canChangeFolder: Boolean(raw.error.canChangeFolder ?? raw.error.can_change_folder ?? false),
        prevScreen: 'welcome',
      }
    }
    if (raw.league && typeof raw.league === 'object') {
      state.league = {
        found: Boolean(raw.league.found),
        path: raw.league.path || null,
      }
    } else if (typeof raw.leagueDetected === 'boolean' || typeof raw.league_detected === 'boolean') {
      state.league = {
        found: Boolean(raw.leagueDetected ?? raw.league_detected),
        path: raw.leaguePath ?? raw.league_path ?? null,
      }
    } else if (typeof raw.leaguePath === 'string' || typeof raw.league_path === 'string') {
      const lp = raw.leaguePath ?? raw.league_path
      state.league = { found: Boolean(lp), path: lp || null }
    }
  }

  // ─── Backend Event Handler ───
  function handleBackendEvent(event, data) {
    if (event === 'league') {
      const found = Boolean(data.found)
      const path = data.path || null
      if (found !== state.league.found || path !== state.league.path) {
        state.league = { found, path }
        updateLeagueBannerInPlace()
      }
      return
    }

    if (event === 'progress') {
      if (data.operation) state.operation = data.operation
      const pctVal = data.pct ?? data.percent
      if (typeof pctVal === 'number') {
        state.progressPct = Math.max(0, Math.min(100, Math.round(pctVal)))
      }
      if (typeof data.stageIndex === 'number' || typeof data.stage_index === 'number') {
        state.progressStageIndex = data.stageIndex ?? data.stage_index
      } else {
        state.progressStageIndex = null
      }
      const msg = data.message ?? data.stageLabel ?? data.stage_label
      if (typeof msg === 'string') {
        state.progressMessage = msg
      }
      if (data.fromVersion || data.from_version) {
        state.installedVersion = rawVersion(data.fromVersion ?? data.from_version)
      }
      if (data.toVersion || data.to_version) {
        state.version = rawVersion(data.toVersion ?? data.to_version)
      }

      if (state.mode === 'updater' || state.screen === 'updater') {
        state.screen = 'updater'
        if (!updateUpdaterInPlace()) render(false)
      } else {
        const wasInstalling = state.screen === 'installing'
        state.screen = 'installing'
        if (!wasInstalling || !updateProgressInPlace()) {
          render(!wasInstalling)
        }
      }
      return
    }

    if (event === 'complete') {
      state.busy = false
      state.cancelling = false
      state.modal = null
      state.progressPct = 100
      const op = data.operation || state.operation || 'install'
      if (op === 'update') {
        state.progressMessage = 'Restarting towerdive…'
        updateUpdaterInPlace()
        return
      }
      if (data.version) state.version = rawVersion(data.version)
      if (data.installDir ?? data.install_dir) state.installDir = data.installDir ?? data.install_dir
      if (typeof (data.startWithWindows ?? data.start_with_windows) === 'boolean') {
        state.startWithWindows = data.startWithWindows ?? data.start_with_windows
      }
      if (typeof (data.desktopShortcut ?? data.desktop_shortcut) === 'boolean') {
        state.desktopShortcut = data.desktopShortcut ?? data.desktop_shortcut
      }
      state.doneKind = op
      state.screen = 'done'
      render(true)
      const doneAnnouncement =
        op === 'uninstall'
          ? 'towerdive is uninstalled.'
          : op === 'modify'
            ? 'Changes saved.'
            : op === 'repair'
              ? 'Repair complete.'
              : 'towerdive is installed.'
      announce(doneAnnouncement)
      return
    }

    if (event === 'cancelled') {
      state.busy = false
      state.cancelling = false
      state.modal = null
      state.progressPct = 0
      state.progressStageIndex = null
      state.screen = state.operation === 'repair' ? 'manage' : 'options'
      render(true)
      announce('Installation cancelled and rolled back.')
      return
    }

    if (event === 'error') {
      state.busy = false
      state.cancelling = false
      state.modal = null
      const op = data.operation || state.operation || (state.mode === 'updater' ? 'update' : 'install')
      if (state.mode === 'updater') {
        document.documentElement.classList.remove('mode-updater')
        state.mode = 'install'
      }
      state.error = {
        operation: op,
        title: data.title || defaultErrorTitle(op),
        message: data.message || defaultErrorMessage(op),
        detail:
          data.details ||
          data.detail ||
          `${data.code || 'InstallerError'}: ${data.message || 'Operation failed'}\nat ${state.installDir} · setup ${state.version} · per-user`,
        canChangeFolder: Boolean(data.canChangeFolder ?? data.can_change_folder ?? op === 'install'),
        prevScreen: op === 'modify' ? 'modify' : op === 'repair' || op === 'uninstall' ? 'manage' : 'options',
      }
      state.screen = 'error'
      render(true)
      return
    }

    if (event === 'state') {
      hydrateFromState(data)
      render(false)
    }
  }

  function defaultErrorTitle(op) {
    if (op === 'update') return "Couldn't finish updating"
    if (op === 'uninstall') return "Couldn't finish uninstalling"
    if (op === 'repair') return "Couldn't finish repairing"
    if (op === 'modify') return "Couldn't save your options"
    return "Couldn't write to that folder"
  }

  function defaultErrorMessage(op) {
    if (op === 'update') {
      return 'Close any running copy of towerdive and try again. Your settings and sign-in are safe.'
    }
    if (op === 'uninstall') {
      return 'Close any running copy of towerdive so Windows can remove the files, then try again.'
    }
    if (op === 'modify') {
      return 'Windows blocked updating the shortcut or startup entry. Try again in a moment.'
    }
    return `Windows refused write access to ${state.installDir}. Pick a per-user folder (or close any running copy of towerdive) and try again.`
  }

  function errorBadgeLabel(op) {
    if (op === 'update') return 'Update failed'
    if (op === 'uninstall') return 'Uninstall blocked'
    if (op === 'repair') return 'Repair blocked'
    if (op === 'modify') return 'Save failed'
    return 'Install blocked'
  }

  // ─── League Polling (Step 1 only) ───
  function syncLeaguePolling() {
    const shouldPoll = state.screen === 'welcome'
    if (shouldPoll && !leaguePollTimer) {
      leaguePollTimer = setInterval(async () => {
        if (state.screen !== 'welcome') return
        try {
          const res = await ipc('detect_league')
          if (res && typeof res === 'object') {
            const found = Boolean(res.found)
            const path = res.path || null
            if (found !== state.league.found || path !== state.league.path) {
              state.league = { found, path }
              updateLeagueBannerInPlace()
            }
          }
        } catch {
          // Non-fatal informational poll
        }
      }, 2000)
    } else if (!shouldPoll && leaguePollTimer) {
      clearInterval(leaguePollTimer)
      leaguePollTimer = null
    }
  }

  function leagueMarkup() {
    const found = state.league.found
    const titleAttr = found && state.league.path ? ` title="${escapeHtml(state.league.path)}"` : ''
    return (
      `<div id="leagueCallout" class="league-callout" role="status" aria-live="polite"${titleAttr}>` +
      `<span class="${found ? 'status-dot-ok' : 'status-dot-muted'}" aria-hidden="true"></span>` +
      `<span>${
        found
          ? 'League client spotted — towerdive will hook right in once you queue up.'
          : 'No League install spotted yet — install anyway and towerdive connects whenever you add it.'
      }</span>` +
      `</div>`
    )
  }

  function updateLeagueBannerInPlace() {
    const existing = document.getElementById('leagueCallout')
    if (!existing) return
    const tmp = document.createElement('div')
    tmp.innerHTML = leagueMarkup()
    existing.replaceWith(tmp.firstElementChild)
  }

  // ─── In-place Progress & Updater DOM Patchers ───
  function updateProgressInPlace() {
    const pctEl = document.getElementById('progPct')
    const trackEl = document.getElementById('progTrack')
    const fillEl = document.getElementById('progFill')
    const listEl = document.getElementById('progSteps')
    if (!pctEl || !trackEl || !fillEl || !listEl) return false

    pctEl.textContent = `${state.progressPct}%`
    trackEl.setAttribute('aria-valuenow', String(state.progressPct))
    fillEl.style.width = `${state.progressPct}%`

    const stages = getStages()
    const rows = listEl.querySelectorAll('.prog-step-row')
    stages.forEach((stage, idx) => {
      const row = rows[idx]
      if (!row) return
      const status = getStageStatus(stages, idx)
      row.className = `prog-step-row${status === 'done' ? ' done' : status === 'active' ? ' active' : ''}`
      if (status === 'active') {
        row.setAttribute('aria-current', 'step')
        if (state.lastAnnouncedStage !== stage.label) {
          state.lastAnnouncedStage = stage.label
          announce(stage.label)
        }
      } else {
        row.removeAttribute('aria-current')
      }
      const iconEl = row.querySelector('.prog-step-icon')
      const stateEl = row.querySelector('.prog-step-state')
      if (iconEl) {
        iconEl.innerHTML = status === 'done' ? ICON.check : `<span class="prog-step-dot" aria-hidden="true"></span>`
      }
      if (stateEl) {
        stateEl.textContent = status === 'done' ? 'Done' : status === 'active' ? 'Working…' : ''
      }
    })
    return true
  }

  function updateUpdaterInPlace() {
    const fillEl = document.getElementById('updaterProgFill')
    const trackEl = document.getElementById('updaterProgTrack')
    const subEl = document.getElementById('updaterSub')
    if (!fillEl || !trackEl) return false
    fillEl.style.width = `${state.progressPct}%`
    trackEl.setAttribute('aria-valuenow', String(state.progressPct))
    if (subEl && state.progressMessage) {
      subEl.textContent = state.progressMessage
    }
    return true
  }

  // ─── Render Primitives ───
  function renderTitlebar() {
    return (
      `<header class="win-titlebar" data-drag-region="true">` +
      `<div class="win-brand">` +
      `<span class="wordmark">${TOWER_MARK(15, 21)}<span>tower<span class="wordmark-accent">dive</span></span></span>` +
      `<span class="ver-chip">${escapeHtml(formatVersion(state.version))}</span>` +
      `</div>` +
      `<div class="win-controls">` +
      `<button type="button" class="win-ctrl" data-action="minimize" aria-label="Minimize">${ICON.min}</button>` +
      `<button type="button" class="win-ctrl close" data-action="close" aria-label="Close setup">${ICON.close}</button>` +
      `</div>` +
      `</header>`
    )
  }

  function getActiveStepIndex() {
    if (state.screen === 'welcome') return 0
    if (state.screen === 'options') return 1
    if (state.screen === 'installing' && state.operation === 'install') return 2
    if (state.screen === 'done' && state.doneKind === 'install') return 3
    if (state.screen === 'error' && state.error?.operation === 'install') return 2
    return -1
  }

  function renderStepStrip() {
    const activeIdx = getActiveStepIndex()
    if (activeIdx < 0) return ''
    const steps = ['01 Setup', '02 Options', '03 Install', '04 Ready']
    return (
      `<nav class="step-strip" aria-label="Setup steps">` +
      steps
        .map((label, idx) => {
          const cls = idx < activeIdx ? 'done' : idx === activeIdx ? 'active' : ''
          const aria = idx === activeIdx ? ` aria-current="step"` : ''
          return `<span class="step-item ${cls}"${aria}><span class="step-pip" aria-hidden="true"></span>${label}</span>`
        })
        .join('') +
      `</nav>`
    )
  }

  function renderDisclaimer() {
    return (
      `<div class="win-disclaimer">` +
      `<span>towerdive isn't endorsed by Riot Games and doesn't reflect their views.</span>` +
      `<span class="disclaimer-spec">~${state.footprintMb} MB · Per-user</span>` +
      `</div>`
    )
  }

  function renderOptionCards() {
    return (
      `<div class="opt-cards">` +
      `<button type="button" class="opt-card" role="switch" aria-checked="${state.startWithWindows}" data-toggle="startWithWindows">` +
      `<span class="opt-card-check" aria-hidden="true">${ICON.check}</span>` +
      `<span class="opt-label">Start with Windows</span>` +
      `<span class="opt-desc">Launches quietly at sign-in for champ select.</span>` +
      `</button>` +
      `<button type="button" class="opt-card" role="switch" aria-checked="${state.desktopShortcut}" data-toggle="desktopShortcut">` +
      `<span class="opt-card-check" aria-hidden="true">${ICON.check}</span>` +
      `<span class="opt-label">Desktop shortcut</span>` +
      `<span class="opt-desc">Adds a Desktop icon alongside Start Menu.</span>` +
      `</button>` +
      `</div>`
    )
  }

  // ─── Screen Renderers ───
  function renderWelcome() {
    const body =
      `<div>` +
      `<h1 class="wiz-h1" tabindex="-1">Install towerdive</h1>` +
      `<p class="wiz-lead">Fast, ad-free League stats, one-click rune import, and post-game debriefs. Installs just for your Windows account — no admin prompt.</p>` +
      `</div>` +
      leagueMarkup() +
      `<div class="td-panel spec-grid">` +
      `<div><div class="label-caps spec-label">Footprint</div><div class="spec-value">~${state.footprintMb} MB</div></div>` +
      `<div><div class="label-caps spec-label">Permissions</div><div class="spec-value">Per-user</div></div>` +
      `<div><div class="label-caps spec-label">Updates</div><div class="spec-value">Signed · silent</div></div>` +
      `</div>`

    const footer =
      `<footer class="win-footer">` +
      `<button type="button" class="btn btn-ghost" data-action="close">Cancel</button>` +
      `<div class="footer-actions">` +
      `<button type="button" class="btn btn-primary" data-nav="options">Next ${ICON.chev}</button>` +
      `</div>` +
      `</footer>`

    return { body, footer }
  }

  function renderOptions() {
    const invalid = Boolean(state.pathError)
    const body =
      `<div>` +
      `<h1 class="wiz-h1" tabindex="-1">Installation options</h1>` +
      `<p class="wiz-lead">Choose where towerdive lives and how it launches. You can rerun setup anytime to change these.</p>` +
      `</div>` +
      renderOptionCards() +
      `<div class="folder-block">` +
      `<div class="folder-head">` +
      `<label class="label-caps spec-label" for="installPathInput">Install folder</label>` +
      `<span class="folder-hint">~${state.footprintMb} MB · Per-user (no admin)</span>` +
      `</div>` +
      `<div class="folder-field">` +
      `<input id="installPathInput" type="text" class="folder-input${invalid ? ' is-invalid' : ''}" value="${escapeHtml(state.installDir)}" spellcheck="false" autocomplete="off" aria-invalid="${invalid}" aria-describedby="pathError" />` +
      `<button type="button" class="btn btn-outline" data-action="pickFolder">${ICON.folder} Browse…</button>` +
      `</div>` +
      `<div id="pathError" class="field-error" role="alert"${invalid ? '' : ' hidden'}>` +
      `<span class="status-diamond-err" aria-hidden="true"></span>` +
      `<span id="pathErrorText">${escapeHtml(state.pathError || '')}</span>` +
      `</div>` +
      `</div>`

    const footer =
      `<footer class="win-footer">` +
      `<button type="button" class="btn btn-ghost" data-action="close">Cancel</button>` +
      `<div class="footer-actions">` +
      `<button type="button" class="btn btn-outline" data-nav="welcome">Back</button>` +
      `<button type="button" id="installSubmitBtn" class="btn btn-primary" data-action="startInstall"${invalid || state.busy ? ' disabled' : ''}>Install towerdive</button>` +
      `</div>` +
      `</footer>`

    return { body, footer }
  }

  function renderModify() {
    const body =
      `<div>` +
      `<h1 class="wiz-h1" tabindex="-1">Installation options</h1>` +
      `<p class="wiz-lead">Choose how towerdive launches and where shortcuts appear. Changes apply right away.</p>` +
      `</div>` +
      renderOptionCards() +
      `<div class="td-panel">` +
      `<div class="static-meta-row">` +
      `<div class="static-meta-left">` +
      `<div class="label-caps spec-label">Install folder</div>` +
      `<div class="static-meta-path" title="${escapeHtml(state.installDir)}">${escapeHtml(state.installDir)}</div>` +
      `</div>` +
      `<span class="static-meta-note">Fixed · reinstall to move</span>` +
      `</div>` +
      `</div>`

    const footer =
      `<footer class="win-footer">` +
      `<button type="button" class="btn btn-ghost" data-action="close">Cancel</button>` +
      `<div class="footer-actions">` +
      `<button type="button" class="btn btn-outline" data-nav="manage">Back</button>` +
      `<button type="button" class="btn btn-primary" data-action="saveOptions"${state.busy ? ' disabled' : ''}>${state.busy ? 'Saving…' : 'Save changes'}</button>` +
      `</div>` +
      `</footer>`

    return { body, footer }
  }

  function renderInstalling() {
    const stages = getStages()
    const title =
      state.operation === 'repair'
        ? 'Repairing towerdive'
        : state.operation === 'uninstall'
          ? 'Uninstalling towerdive'
          : 'Installing towerdive'

    const body =
      `<div class="prog-head">` +
      `<h1 class="wiz-h1" tabindex="-1">${title}</h1>` +
      `<span id="progPct" class="prog-pct" aria-hidden="true">${state.progressPct}%</span>` +
      `</div>` +
      `<div id="progTrack" class="prog-track" role="progressbar" aria-label="${title}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${state.progressPct}">` +
      `<div id="progFill" class="prog-fill" style="width:${state.progressPct}%"></div>` +
      `</div>` +
      `<div class="td-panel prog-panel">` +
      `<div id="progSteps" class="prog-steps">` +
      stages
        .map((stage, idx) => {
          const status = getStageStatus(stages, idx)
          const cls = status === 'done' ? 'done' : status === 'active' ? 'active' : ''
          const aria = status === 'active' ? ` aria-current="step"` : ''
          const icon = status === 'done' ? ICON.check : `<span class="prog-step-dot" aria-hidden="true"></span>`
          const statusLabel = status === 'done' ? 'Done' : status === 'active' ? 'Working…' : ''
          return (
            `<div class="prog-step-row ${cls}"${aria}>` +
            `<span class="prog-step-left"><span class="prog-step-icon">${icon}</span><span>${escapeHtml(stage.label)}</span></span>` +
            `<span class="prog-step-state">${statusLabel}</span>` +
            `</div>`
          )
        })
        .join('') +
      `</div>` +
      `</div>`

    const canCancel = state.operation !== 'uninstall'
    const footer =
      `<footer class="win-footer">` +
      (canCancel
        ? `<button type="button" class="btn btn-ghost" data-action="requestCancel"${state.cancelling ? ' disabled' : ''}>${state.cancelling ? 'Rolling back…' : 'Cancel'}</button>`
        : `<span class="footer-meta">Removing towerdive…</span>`) +
      `<span class="footer-meta" title="${escapeHtml(state.installDir)}">${escapeHtml(state.installDir)}</span>` +
      `</footer>`

    return { body, footer }
  }

  function renderDone() {
    const kind = state.doneKind || 'install'
    const isUninstall = kind === 'uninstall'

    let headline = "You're in."
    let lead = 'Queue up — towerdive will meet you in champ select.'
    if (kind === 'modify') {
      headline = 'Changes saved.'
      lead = 'Your shortcuts and Windows startup preferences are up to date.'
    } else if (kind === 'repair') {
      headline = 'Repair complete.'
      lead = "towerdive.exe and the towerdive:// link are fresh again. Your settings weren't touched."
    } else if (isUninstall) {
      headline = 'towerdive is uninstalled.'
      lead = state.removeUserData
        ? 'Removed from this Windows account along with local settings and sign-in data.'
        : 'Removed from this Windows account. Your local settings were kept in case you come back.'
    }

    const chips = !isUninstall
      ? `<div class="chip-row">` +
        `<span class="ver-chip">${escapeHtml(formatVersion(state.version))} installed</span>` +
        (state.startWithWindows ? `<span class="ver-chip">Starts with Windows</span>` : '') +
        (state.desktopShortcut ? `<span class="ver-chip">Desktop shortcut</span>` : '') +
        (!state.startWithWindows && !state.desktopShortcut ? `<span class="ver-chip">Start Menu only</span>` : '') +
        `</div>`
      : ''

    const launchPanel = !isUninstall
      ? `<div class="td-panel done-launch-panel">` +
        `<div class="opt-row">` +
        `<div>` +
        `<div class="opt-label">Launch towerdive now</div>` +
        `<div class="opt-desc">Opens right away so you can sign in or scout a profile.</div>` +
        `</div>` +
        `<button type="button" class="td-switch" role="switch" aria-checked="${state.launchOnFinish}" aria-label="Launch towerdive now" data-toggle="launchOnFinish"></button>` +
        `</div>` +
        `</div>`
      : ''

    const body =
      `<div class="done-wrap">` +
      TOWER_MARK(34, 48, 'dive-anim') +
      `<div>` +
      `<h1 class="wiz-h1 wiz-h1-lg" tabindex="-1">${headline}</h1>` +
      `<p class="wiz-lead">${lead}</p>` +
      `</div>` +
      chips +
      launchPanel +
      `</div>`

    const primaryLabel = state.busy ? 'Launching…' : state.launchOnFinish ? `${ICON.play} Launch towerdive` : 'Finish'

    const footer = isUninstall
      ? `<footer class="win-footer">` +
        `<span class="footer-meta">Per-user install removed</span>` +
        `<button type="button" class="btn btn-primary" data-action="close">Close</button>` +
        `</footer>`
      : `<footer class="win-footer">` +
        `<button type="button" class="btn btn-ghost" data-action="close">Close</button>` +
        `<button type="button" id="donePrimaryBtn" class="btn btn-primary btn-lg" data-action="finishDone"${state.busy ? ' disabled' : ''}>${primaryLabel}</button>` +
        `</footer>`

    return { body, footer }
  }

  function renderManage() {
    const installedVer = formatVersion(state.installedVersion || state.version)
    const body =
      `<div class="manage-head">` +
      `<div class="manage-title-wrap">` +
      `<h1 class="wiz-h1" tabindex="-1">towerdive ${escapeHtml(installedVer)}</h1>` +
      `<div class="manage-path" title="${escapeHtml(state.installDir)}">${escapeHtml(state.installDir)}</div>` +
      `</div>` +
      `<button type="button" class="btn btn-primary btn-sm" data-action="launchNow"${state.busy ? ' disabled' : ''}>${ICON.play} ${state.busy ? 'Launching…' : 'Launch'}</button>` +
      `</div>` +
      `<div class="td-panel">` +
      `<button type="button" class="action-row" data-nav="modify">` +
      `<div class="action-row-body">` +
      `<div class="opt-label">Change shortcuts &amp; startup</div>` +
      `<div class="opt-desc">Desktop shortcut: ${state.desktopShortcut ? 'On' : 'Off'} · Start with Windows: ${state.startWithWindows ? 'On' : 'Off'}</div>` +
      `</div>` +
      `<span class="action-row-chev">${ICON.chev}</span>` +
      `</button>` +
      `<button type="button" class="action-row" data-action="startRepair">` +
      `<div class="action-row-body">` +
      `<div class="opt-label">Repair installation</div>` +
      `<div class="opt-desc">Re-extracts towerdive.exe &amp; repairs towerdive:// link. Keeps settings.</div>` +
      `</div>` +
      `<span class="action-row-chev">${ICON.chev}</span>` +
      `</button>` +
      `<button type="button" id="manageUninstallRow" class="action-row action-row-danger" data-action="openUninstall">` +
      `<div class="action-row-body">` +
      `<div class="opt-label">Uninstall towerdive</div>` +
      `<div class="opt-desc">Remove the desktop app (optionally delete local settings &amp; sign-in).</div>` +
      `</div>` +
      `<span class="action-row-chev">${ICON.chev}</span>` +
      `</button>` +
      `</div>`

    const footer =
      `<footer class="win-footer">` +
      `<span class="footer-meta">Per-user install</span>` +
      `<button type="button" class="btn btn-ghost" data-action="close">Close</button>` +
      `</footer>`

    return { body, footer }
  }

  function renderError() {
    const err = state.error || {
      operation: 'install',
      title: "Couldn't write to that folder",
      message: defaultErrorMessage('install'),
      detail: `AccessDenied (os error 5): failed to stage towerdive.exe\nat ${state.installDir} · setup ${state.version} · per-user`,
      canChangeFolder: true,
      prevScreen: 'options',
    }

    const reassurance =
      err.operation === 'uninstall'
        ? 'Your install is still intact.'
        : err.operation === 'modify'
          ? "Your existing options weren't changed."
          : 'Nothing was partially installed.'

    const actions = err.canChangeFolder
      ? `<button type="button" class="btn btn-primary" data-action="pickAnotherFolder">${ICON.folder} Pick another folder</button>` +
        `<button type="button" class="btn btn-outline" data-action="retryError">${ICON.refresh} Try again</button>`
      : `<button type="button" class="btn btn-primary" data-action="retryError">${ICON.refresh} Try again</button>` +
        `<button type="button" class="btn btn-outline" data-action="close">Close</button>`

    const body =
      `<div class="err-wrap" role="alert" aria-atomic="false">` +
      `<div class="err-badge"><span class="status-diamond-err" aria-hidden="true"></span>${escapeHtml(errorBadgeLabel(err.operation))}</div>` +
      `<h1 class="wiz-h1" tabindex="-1">${escapeHtml(err.title)}</h1>` +
      `<p class="wiz-lead err-lead">${escapeHtml(err.message)}</p>` +
      `<div class="err-actions">${actions}</div>` +
      `<details class="err-details"${state.detailsOpen ? ' open' : ''}>` +
      `<summary>Show details</summary>` +
      `<pre id="errDetailsPre" class="err-pre">${escapeHtml(err.detail)}</pre>` +
      `<div class="err-copy-row">` +
      `<button type="button" id="copyDetailsBtn" class="btn btn-ghost btn-copy-details" data-action="copyDetails">Copy details</button>` +
      `</div>` +
      `</details>` +
      `</div>`

    const footer =
      `<footer class="win-footer">` +
      `<span class="footer-meta">${reassurance}</span>` +
      `<button type="button" class="btn btn-ghost" data-action="close">Close</button>` +
      `</footer>`

    return { body, footer }
  }

  function renderUpdater() {
    const versionBadge =
      state.installedVersion && state.installedVersion !== state.version
        ? `${state.installedVersion} → ${state.version}`
        : formatVersion(state.version)
    const subline = state.progressMessage || 'Restarting automatically…'
    return (
      `<main class="updater-shell" data-drag-region="true" aria-label="Updating towerdive">` +
      `<div class="updater-top">` +
      `<div class="updater-brand">` +
      TOWER_MARK(18, 25) +
      `<div>` +
      `<div class="updater-title">Updating towerdive</div>` +
      `<div id="updaterSub" class="updater-sub">${escapeHtml(subline)}</div>` +
      `</div>` +
      `</div>` +
      `<span class="ver-chip">${escapeHtml(versionBadge)}</span>` +
      `</div>` +
      `<div id="updaterProgTrack" class="prog-track" role="progressbar" aria-label="Updating towerdive" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${state.progressPct}">` +
      `<div id="updaterProgFill" class="prog-fill" style="width:${state.progressPct}%"></div>` +
      `</div>` +
      `</main>`
    )
  }

  function renderModal() {
    if (state.modal === 'uninstall') {
      return (
        `<div class="app-scrim" data-scrim="true">` +
        `<div class="app-dialog" role="dialog" aria-modal="true" aria-labelledby="uninstTitle">` +
        `<div class="app-dialog-head">` +
        `<h2 id="uninstTitle" class="wiz-h2">Uninstall towerdive?</h2>` +
        `<button type="button" class="win-ctrl" data-action="closeModal" aria-label="Close dialog">${ICON.close}</button>` +
        `</div>` +
        `<p class="app-dialog-body">` +
        `This removes towerdive, its shortcuts, and the <code class="inline-code">towerdive://</code> link. Your settings and sign-in stay safe unless you remove them below.` +
        `</p>` +
        `<div class="td-panel nested">` +
        `<div class="opt-row">` +
        `<div>` +
        `<div class="opt-label">Also remove local settings &amp; sign-in</div>` +
        `<div class="opt-desc">Deletes saved preferences, cache &amp; Windows Credential Manager token.</div>` +
        `</div>` +
        `<button type="button" class="td-switch" role="switch" aria-checked="${state.removeUserData}" aria-label="Also remove local settings and sign-in" data-toggle="removeUserData"></button>` +
        `</div>` +
        `</div>` +
        `<div class="app-dialog-actions">` +
        `<button type="button" class="btn btn-outline" data-modal-initial="true" data-action="closeModal">Cancel</button>` +
        `<button type="button" class="btn btn-danger-outline" data-action="confirmUninstall">${ICON.trash} Uninstall</button>` +
        `</div>` +
        `</div>` +
        `</div>`
      )
    }

    if (state.modal === 'cancel') {
      const noun = state.operation === 'repair' ? 'repair' : 'installation'
      const keepLabel = state.operation === 'repair' ? 'Keep repairing' : 'Keep installing'
      return (
        `<div class="app-scrim" data-scrim="true">` +
        `<div class="app-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cancelTitle">` +
        `<div class="app-dialog-head">` +
        `<h2 id="cancelTitle" class="wiz-h2">Cancel ${noun}?</h2>` +
        `<button type="button" class="win-ctrl" data-action="closeModal" aria-label="Close dialog">${ICON.close}</button>` +
        `</div>` +
        `<p class="app-dialog-body">` +
        `Setup will stop and roll back any files it already wrote so nothing is left half-installed.` +
        `</p>` +
        `<div class="app-dialog-actions">` +
        `<button type="button" class="btn btn-outline" data-modal-initial="true" data-action="closeModal">${keepLabel}</button>` +
        `<button type="button" class="btn btn-danger-outline" data-action="confirmCancel">Cancel and roll back</button>` +
        `</div>` +
        `</div>` +
        `</div>`
      )
    }

    return ''
  }

  // ─── Master Render ───
  function render(animateBody = true, focusMode = 'heading') {
    const app = document.getElementById('app')
    if (!app) return
    app.removeAttribute('aria-busy')

    const isUpdater = state.screen === 'updater'
    document.documentElement.classList.toggle('mode-updater', isUpdater)

    if (isUpdater) {
      app.innerHTML = renderUpdater()
      syncLeaguePolling()
      return
    }

    let view
    if (state.screen === 'welcome') view = renderWelcome()
    else if (state.screen === 'options') view = renderOptions()
    else if (state.screen === 'modify') view = renderModify()
    else if (state.screen === 'installing') view = renderInstalling()
    else if (state.screen === 'done') view = renderDone()
    else if (state.screen === 'manage') view = renderManage()
    else if (state.screen === 'error') view = renderError()
    else view = renderWelcome()

    app.innerHTML =
      renderTitlebar() +
      renderStepStrip() +
      `<main class="win-body${animateBody ? ' win-body-animate' : ''}">${view.body}</main>` +
      view.footer +
      renderDisclaimer() +
      renderModal()

    wireScreenInputs()
    syncLeaguePolling()
    applyPostRenderFocus(focusMode)
  }

  function applyPostRenderFocus(focusMode) {
    if (state.modal) {
      const initial = document.querySelector('.app-dialog [data-modal-initial]')
      if (initial instanceof HTMLElement) initial.focus()
      return
    }
    if (focusMode === 'none') return
    if (focusMode === 'path') {
      const input = document.getElementById('installPathInput')
      if (input instanceof HTMLInputElement) {
        input.focus()
        input.select()
        return
      }
    }
    if (focusMode === 'restore' && state.modalTriggerSelector) {
      const target = document.querySelector(state.modalTriggerSelector)
      if (target instanceof HTMLElement) {
        target.focus()
        return
      }
    }
    const heading = document.querySelector('.win-body h1')
    if (heading instanceof HTMLElement) heading.focus({ preventScroll: true })
  }

  // ─── Input Wiring (in-place validation without focus loss) ───
  function wireScreenInputs() {
    const pathInput = document.getElementById('installPathInput')
    if (pathInput instanceof HTMLInputElement) {
      pathInput.addEventListener('input', () => {
        state.installDir = pathInput.value
        runPathValidation(state.installDir)
      })
    }
  }

  function syncPathErrorDom() {
    const input = document.getElementById('installPathInput')
    const errBox = document.getElementById('pathError')
    const errText = document.getElementById('pathErrorText')
    const submitBtn = document.getElementById('installSubmitBtn')
    const invalid = Boolean(state.pathError)

    if (input) {
      input.classList.toggle('is-invalid', invalid)
      input.setAttribute('aria-invalid', String(invalid))
    }
    if (errBox && errText) {
      errBox.hidden = !invalid
      errText.textContent = state.pathError || ''
    }
    if (submitBtn instanceof HTMLButtonElement) {
      submitBtn.disabled = invalid || state.busy
    }
  }

  function runPathValidation(pathValue) {
    if (validateTimer) clearTimeout(validateTimer)
    const localErr = validatePathLocally(pathValue)
    state.pathError = localErr
    syncPathErrorDom()
    if (localErr) return

    const seq = ++validateSeq
    validateTimer = setTimeout(async () => {
      try {
        const res = await ipc('validate_path', { path: pathValue.trim() })
        if (seq !== validateSeq || state.screen !== 'options') return
        if (res && res.valid === false) {
          state.pathError = res.reason || "Couldn't use that folder. Pick another location."
        } else {
          state.pathError = null
        }
        syncPathErrorDom()
      } catch {
        // Keep local validation result if IPC command isn't supported
      }
    }, 180)
  }

  // ─── Actions ───
  async function handleAction(action, triggerEl) {
    if (action === 'minimize') {
      ipc('window_minimize').catch(() => {})
      return
    }

    if (action === 'close') {
      if (state.screen === 'installing' && state.operation !== 'uninstall' && !state.cancelling) {
        openModal('cancel', '[data-action="requestCancel"]')
        return
      }
      ipc('window_close').catch(() => {})
      return
    }

    if (action === 'pickFolder') {
      try {
        const res = await ipc('pick_folder', { currentDir: state.installDir })
        const picked = typeof res === 'string' ? res : res?.path
        if (picked) {
          state.installDir = picked
          const input = document.getElementById('installPathInput')
          if (input instanceof HTMLInputElement) input.value = picked
          runPathValidation(picked)
        }
      } catch {
        // Cancelled or unavailable
      }
      return
    }

    if (action === 'startInstall') {
      const localErr = validatePathLocally(state.installDir)
      if (localErr) {
        state.pathError = localErr
        syncPathErrorDom()
        document.getElementById('installPathInput')?.focus()
        return
      }
      state.busy = true
      state.operation = 'install'
      state.progressPct = 0
      state.progressStageIndex = 0
      state.lastAnnouncedStage = ''
      state.screen = 'installing'
      render(true)
      try {
        await ipc('start_install', {
          installDir: state.installDir.trim(),
          startWithWindows: state.startWithWindows,
          desktopShortcut: state.desktopShortcut,
          repair: false,
        })
      } catch (err) {
        handleBackendEvent('error', {
          operation: 'install',
          message: err?.message,
          canChangeFolder: true,
        })
      }
      return
    }

    if (action === 'startRepair') {
      state.busy = true
      state.operation = 'repair'
      state.progressPct = 0
      state.progressStageIndex = 0
      state.lastAnnouncedStage = ''
      state.screen = 'installing'
      render(true)
      try {
        await ipc('start_install', {
          installDir: state.installDir.trim(),
          startWithWindows: state.startWithWindows,
          desktopShortcut: state.desktopShortcut,
          repair: true,
        })
      } catch (err) {
        handleBackendEvent('error', {
          operation: 'repair',
          message: err?.message,
          canChangeFolder: false,
        })
      }
      return
    }

    if (action === 'saveOptions') {
      state.busy = true
      render(false, 'none')
      try {
        await ipc('save_options', {
          startWithWindows: state.startWithWindows,
          desktopShortcut: state.desktopShortcut,
        })
      } catch (err) {
        handleBackendEvent('error', {
          operation: 'modify',
          message: err?.message,
          canChangeFolder: false,
        })
      }
      return
    }

    if (action === 'openUninstall') {
      state.removeUserData = false
      openModal('uninstall', '#manageUninstallRow')
      return
    }

    if (action === 'requestCancel') {
      openModal('cancel', '[data-action="requestCancel"]')
      return
    }

    if (action === 'closeModal') {
      closeModal()
      return
    }

    if (action === 'confirmCancel') {
      state.modal = null
      state.cancelling = true
      render(false, 'none')
      announce('Cancelling installation and rolling back.')
      try {
        await ipc('cancel_install')
      } catch {
        handleBackendEvent('cancelled', { rolledBack: true })
      }
      return
    }

    if (action === 'confirmUninstall') {
      state.modal = null
      state.busy = true
      state.operation = 'uninstall'
      state.progressPct = 0
      state.progressStageIndex = 0
      state.lastAnnouncedStage = ''
      state.screen = 'installing'
      render(true)
      try {
        await ipc('start_uninstall', { removeUserData: state.removeUserData })
      } catch (err) {
        handleBackendEvent('error', {
          operation: 'uninstall',
          message: err?.message,
          canChangeFolder: false,
        })
      }
      return
    }

    if (action === 'finishDone') {
      if (!state.launchOnFinish) {
        ipc('window_close').catch(() => {})
        return
      }
      state.busy = true
      render(false, 'none')
      try {
        await ipc('launch_app', { close: true })
      } catch {
        // Fallback: clear busy if preview or launch failed without closing
      } finally {
        if (!hasNativeIpc) {
          setTimeout(() => {
            state.busy = false
            render(false, 'none')
          }, 900)
        }
      }
      return
    }

    if (action === 'launchNow') {
      state.busy = true
      render(false, 'none')
      try {
        await ipc('launch_app', { close: true })
      } finally {
        if (!hasNativeIpc) {
          setTimeout(() => {
            state.busy = false
            render(false, 'none')
          }, 900)
        }
      }
      return
    }

    if (action === 'pickAnotherFolder') {
      state.error = null
      state.screen = 'options'
      render(true, 'path')
      return
    }

    if (action === 'retryError') {
      const op = state.error?.operation || 'install'
      state.error = null
      if (op === 'repair') handleAction('startRepair')
      else if (op === 'uninstall') handleAction('confirmUninstall')
      else if (op === 'modify') handleAction('saveOptions')
      else handleAction('startInstall')
      return
    }

    if (action === 'copyDetails') {
      const pre = document.getElementById('errDetailsPre')
      const btn = triggerEl instanceof HTMLElement ? triggerEl : document.getElementById('copyDetailsBtn')
      const text = pre?.textContent || ''
      const selectFallback = () => {
        const sel = window.getSelection()
        if (pre && sel) sel.selectAllChildren(pre)
        announce('Details selected, press Ctrl C to copy')
      }
      if (!navigator.clipboard?.writeText) {
        selectFallback()
        return
      }
      navigator.clipboard.writeText(text).then(() => {
        if (btn) btn.textContent = 'Copied'
        announce('Details copied')
        if (copyResetTimer) clearTimeout(copyResetTimer)
        copyResetTimer = setTimeout(() => {
          const currentBtn = document.getElementById('copyDetailsBtn')
          if (currentBtn) currentBtn.textContent = 'Copy details'
        }, 1500)
      }, selectFallback)
    }
  }

  function openModal(kind, triggerSelector) {
    state.modal = kind
    state.modalTriggerSelector = triggerSelector || null
    render(false, 'modal')
  }

  function closeModal() {
    state.modal = null
    render(false, 'restore')
  }

  // ─── Event Delegation (Clicks, Toggles, Dragging, Keyboard) ───
  function wireGlobalEvents() {
    const app = document.getElementById('app')
    if (!app) return

    // Native window dragging on titlebar / updater surface
    app.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return
      const target = e.target
      if (!(target instanceof Element)) return
      if (target.closest('button, input, a, summary, [data-no-drag]')) return
      if (target.closest('[data-drag-region="true"]')) {
        ipc('window_drag').catch(() => {})
      }
    })

    // Unified click delegation
    app.addEventListener('click', (e) => {
      const target = e.target
      if (!(target instanceof Element)) return

      // Scrim backdrop click closes modal safely
      if (target.hasAttribute('data-scrim') && state.modal && !state.cancelling) {
        closeModal()
        return
      }

      const toggleEl = target.closest('[data-toggle]')
      if (toggleEl instanceof HTMLElement) {
        const key = toggleEl.dataset.toggle
        if (key && key in state) {
          state[key] = !state[key]
          toggleEl.setAttribute('aria-checked', String(state[key]))
          if (key === 'launchOnFinish') {
            const btn = document.getElementById('donePrimaryBtn')
            if (btn) {
              btn.innerHTML = state.launchOnFinish ? `${ICON.play} Launch towerdive` : 'Finish'
            }
          }
        }
        return
      }

      const navEl = target.closest('[data-nav]')
      if (navEl instanceof HTMLElement) {
        const next = navEl.dataset.nav
        if (next) {
          state.screen = next
          if (next === 'options') {
            state.pathError = validatePathLocally(state.installDir)
          }
          render(true)
        }
        return
      }

      const actionEl = target.closest('[data-action]')
      if (actionEl instanceof HTMLElement) {
        handleAction(actionEl.dataset.action, actionEl)
      }
    })

    // Global keyboard handling (Escape, Modal Focus Trap, Safe Enter)
    document.addEventListener('keydown', (e) => {
      // Focus trap when modal is open
      if (state.modal && e.key === 'Tab') {
        const dialog = document.querySelector('.app-dialog')
        if (!dialog) return
        const focusables = Array.from(
          dialog.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
        return
      }

      if (e.key === 'Escape') {
        if (state.modal && !state.cancelling) {
          e.preventDefault()
          closeModal()
          return
        }
        if (state.screen === 'installing' && state.operation !== 'uninstall' && !state.cancelling) {
          e.preventDefault()
          openModal('cancel', '[data-action="requestCancel"]')
        }
        return
      }

      if (e.key === 'Enter' && !state.modal) {
        const active = document.activeElement
        if (active instanceof HTMLInputElement && active.id === 'installPathInput') {
          e.preventDefault()
          if (!state.pathError && !state.busy) {
            handleAction('startInstall')
          }
          return
        }
        if (active && active.closest("button, a, summary, input, [role='switch']")) {
          return
        }
        if (state.screen === 'welcome') {
          e.preventDefault()
          state.screen = 'options'
          state.pathError = validatePathLocally(state.installDir)
          render(true)
        } else if (state.screen === 'done' && !state.busy) {
          e.preventDefault()
          if (state.doneKind === 'uninstall') handleAction('close')
          else handleAction('finishDone')
        }
      }
    })
  }

  // ─── Bootstrap ───
  async function init() {
    wireGlobalEvents()

    const cfg = getPreviewConfig()
    if (!hasNativeIpc) {
      document.documentElement.classList.add('preview-framed')
      if (cfg.reducedMotion) {
        document.documentElement.classList.add('reduced-motion')
      }
    }

    try {
      const initial = await ipc('get_state')
      hydrateFromState(initial)
    } catch {
      // Proceed with defaults if get_state unavailable
    }

    // Determine initial screen (supports both standalone browser ?preview=... and native --preview=...)
    const previewTarget = !hasNativeIpc ? cfg.preview : state.previewScreen || null
    if (previewTarget) {
      const p = previewTarget
      if (p === 'options') {
        state.screen = 'options'
        state.pathError = validatePathLocally(state.installDir)
      } else if (p === 'installing') {
        state.screen = 'installing'
        state.operation = cfg.opParam || 'install'
        state.progressPct = Number.isFinite(cfg.pctParam) && previewParams.has('pct') ? cfg.pctParam : 68
        if (cfg.cancelModal) state.modal = 'cancel'
        if (cfg.animate) {
          render(false)
          runMockProgress(state.operation)
          return
        }
      } else if (p === 'done') {
        state.screen = 'done'
        state.doneKind = cfg.opParam || 'install'
      } else if (p === 'manage') {
        state.screen = 'manage'
      } else if (p === 'modify') {
        state.screen = 'modify'
      } else if (p === 'uninstall') {
        state.screen = 'manage'
        state.modal = 'uninstall'
      } else if (p === 'updater') {
        state.mode = 'updater'
        state.screen = 'updater'
        state.progressPct = Number.isFinite(cfg.pctParam) && previewParams.has('pct') ? cfg.pctParam : 68
      } else if (p === 'error') {
        state.screen = 'error'
        state.detailsOpen = cfg.detailsOpen
        state.error = {
          operation: cfg.opParam || 'install',
          title: "Couldn't write to that folder",
          message:
            'Windows refused write access to C:\\Program Files\\towerdive. Pick a per-user folder (or close any running copy of towerdive) and try again.',
          detail:
            'AccessDenied (os error 5): failed to stage towerdive.exe\nat C:\\Program Files\\towerdive · setup 0.3.0 · per-user',
          canChangeFolder: true,
          prevScreen: 'options',
        }
      } else {
        state.screen = 'welcome'
      }
    } else if (state.mode === 'updater') {
      state.screen = 'updater'
      state.operation = 'update'
      state.progressPct = 10
    } else if (state.mode === 'uninstall') {
      state.screen = 'manage'
      state.modal = 'uninstall'
    } else if (state.mode === 'manage') {
      state.screen = 'manage'
    } else if (state.mode === 'error') {
      state.screen = 'error'
    } else {
      state.screen = 'welcome'
    }

    render(false)
  }

  document.addEventListener('DOMContentLoaded', init)
})()
