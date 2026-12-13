#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const desktopPkgPath = path.join(repoRoot, 'apps', 'desktop', 'package.json')
const tauriExePath = path.join(repoRoot, 'apps', 'desktop', 'src-tauri', 'target', 'release', 'towerdive.exe')
const installerManifestPath = path.join(repoRoot, 'apps', 'desktop', 'src-installer', 'Cargo.toml')
const installerExePath = path.join(
  repoRoot,
  'apps',
  'desktop',
  'src-installer',
  'target',
  'release',
  'towerdive-setup.exe',
)
const bundleDir = path.join(repoRoot, 'apps', 'desktop', 'src-installer', 'target', 'release', 'bundle')

function parseArgs(argv) {
  const opts = {
    skipAppBuild: false,
    sign: false,
    tag: null,
    repo: null,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--skip-app-build') {
      opts.skipAppBuild = true
    } else if (arg === '--sign') {
      opts.sign = true
    } else if (arg === '--tag') {
      opts.tag = argv[i + 1] ?? null
      i += 1
    } else if (arg.startsWith('--tag=')) {
      opts.tag = arg.slice('--tag='.length)
    } else if (arg === '--repo') {
      opts.repo = argv[i + 1] ?? null
      i += 1
    } else if (arg.startsWith('--repo=')) {
      opts.repo = arg.slice('--repo='.length)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return opts
}

function run(cmd, args, { env = process.env } = {}) {
  const result = spawnSync(cmd, args, {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
    shell: false,
  })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${cmd} ${args.join(' ')}`)
  }
}

function runPnpm(args, { env = process.env } = {}) {
  if (process.platform === 'win32') {
    run('cmd.exe', ['/d', '/s', '/c', 'pnpm', ...args], { env })
    return
  }
  run('pnpm', args, { env })
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const pkg = JSON.parse(readFileSync(desktopPkgPath, 'utf8'))
  const version = pkg.version
  if (!version || typeof version !== 'string') {
    throw new Error(`Missing version in ${desktopPkgPath}`)
  }

  if (!opts.skipAppBuild || !existsSync(tauriExePath)) {
    console.log(`[build-installer] Building towerdive.exe v${version}...`)
    runPnpm(['--filter', 'desktop', 'tauri', 'build', '--no-bundle'])
  } else {
    console.log(`[build-installer] Reusing existing ${tauriExePath}`)
  }

  if (!existsSync(tauriExePath)) {
    throw new Error(`Expected release binary not found at ${tauriExePath}`)
  }

  console.log('[build-installer] Building custom Windows setup executable...')
  run('cargo', ['build', '--release', '--manifest-path', installerManifestPath], {
    env: {
      ...process.env,
      TOWERDIVE_PAYLOAD_PATH: tauriExePath,
    },
  })

  if (!existsSync(installerExePath)) {
    throw new Error(`Expected installer binary not found at ${installerExePath}`)
  }

  mkdirSync(bundleDir, { recursive: true })
  const bundleExeName = `towerdive_${version}_x64-setup.exe`
  const bundleExePath = path.join(bundleDir, bundleExeName)
  copyFileSync(installerExePath, bundleExePath)

  const artifacts = [bundleExePath]

  if (opts.sign) {
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: standalone release script, not a turbo task
    const hasSigningKey = Boolean(process.env.TAURI_SIGNING_PRIVATE_KEY || process.env.TAURI_SIGNING_PRIVATE_KEY_PATH)
    if (!hasSigningKey) {
      throw new Error('--sign requires TAURI_SIGNING_PRIVATE_KEY (or TAURI_SIGNING_PRIVATE_KEY_PATH) in env')
    }
    console.log(`[build-installer] Signing ${bundleExeName} (app-version ${version})...`)
    runPnpm(['--filter', 'desktop', 'tauri', 'signer', 'sign', '--app-version', version, bundleExePath])

    const sigPath = `${bundleExePath}.sig`
    if (!existsSync(sigPath)) {
      throw new Error(`Expected signature file not found at ${sigPath}`)
    }
    artifacts.push(sigPath)

    if (opts.tag && opts.repo) {
      const signature = readFileSync(sigPath, 'utf8').trim()
      const downloadUrl = `https://github.com/${opts.repo}/releases/download/${opts.tag}/${bundleExeName}`
      const latestJson = {
        version,
        notes: 'See the commit log for changes.',
        pub_date: new Date().toISOString(),
        platforms: {
          'windows-x86_64': { signature, url: downloadUrl },
          'windows-x86_64-nsis': { signature, url: downloadUrl },
        },
      }
      const latestPath = path.join(bundleDir, 'latest.json')
      writeFileSync(latestPath, `${JSON.stringify(latestJson, null, 2)}\n`, 'utf8')
      artifacts.push(latestPath)
    }
  }

  console.log('\n[build-installer] Artifacts ready:')
  for (const artifact of artifacts) {
    const size = statSync(artifact).size
    console.log(`  - ${path.relative(repoRoot, artifact)} (${formatMb(size)})`)
  }
}

main()
