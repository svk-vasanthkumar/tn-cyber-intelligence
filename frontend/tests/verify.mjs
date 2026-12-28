import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const frontendDir = path.resolve(__dirname, '..')
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const origin = 'http://127.0.0.1:5173'

const suites = [
  'test:showcase',
  'test:shell',
  'test:mock',
  'test:auth',
  'test:dashboard',
  'test:complaints',
  'test:intelligence',
  'test:investigations',
  'test:agents',
  'test:specialists',
  'test:risk',
  'test:evidence',
  'test:reviews',
  'test:reports',
  'test:admin',
  'test:audit',
  'test:system',
  'test:e2e',
  'test:resilience',
  'test:quality',
  'test:api-client',
  'test:api-mode',
  'test:api-auth-client',
  'test:api-auth',
  'test:api-complaints-client',
  'test:api-intelligence-client',
  'test:api-complaints',
  'test:api-intelligence',
  'test:api-investigations-client',
  'test:api-agents-client',
  'test:api-investigations',
  'test:api-agents',
  'test:api-specialists-client',
  'test:api-risk-client',
  'test:api-evidence-client',
  'test:api-specialists',
  'test:api-risk',
  'test:api-evidence',
  'test:api-reviews-client',
  'test:api-reports-client',
  'test:api-reviews',
  'test:api-reports',
  'test:api-administration-client',
  'test:api-administration-live',
  'test:api-route-acceptance',
]

function runCommand(args, label) {
  return new Promise((resolve) => {
    const start = Date.now()
    const child = spawn(npmCmd, args, {
      cwd: frontendDir,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    child.on('exit', (code) => {
      resolve({ label, ok: code === 0, code: code ?? 1, ms: Date.now() - start })
    })
  })
}

async function waitForServer(timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/login`)
      if (res.ok) return true
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  return false
}

function stopTree(child) {
  if (!child || child.killed || child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    })
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
  }
}

async function main() {
  const results = []
  const lint = await runCommand(['run', 'lint'], 'lint')
  results.push(lint)
  if (!lint.ok) {
    printSummary(results)
    process.exit(1)
  }

  const build = await runCommand(['run', 'build'], 'build')
  results.push(build)
  if (!build.ok) {
    printSummary(results)
    process.exit(1)
  }

  const vite = spawn(
    npmCmd,
    ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
    {
      cwd: frontendDir,
      stdio: 'ignore',
      detached: process.platform !== 'win32',
      shell: process.platform === 'win32',
    },
  )

  try {
    const ready = await waitForServer()
    if (!ready) {
      console.error('Vite dev server failed to start on ' + origin)
      process.exit(1)
    }

    for (const suite of suites) {
      console.log(`\n=== ${suite} ===`)
      const res = await runCommand(['run', suite], suite)
      results.push(res)
    }
  } finally {
    stopTree(vite)
  }

  printSummary(results)
  const failed = results.filter((r) => !r.ok)
  process.exit(failed.length > 0 ? 1 : 0)
}

function printSummary(results) {
  console.log('\n=== FRONTEND VERIFICATION SUMMARY ===')
  for (const r of results) {
    const status = r.ok ? 'PASS' : `FAIL (exit ${r.code})`
    console.log(`${status.padEnd(14)} ${r.label.padEnd(22)} ${(r.ms / 1000).toFixed(1)}s`)
  }
  const passed = results.filter((r) => r.ok).length
  console.log(`Total: ${passed}/${results.length} passed`)
}

await main()
