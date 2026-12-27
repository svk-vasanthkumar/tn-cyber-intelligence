import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  page.setDefaultTimeout(12000)

  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })

  async function axe(label) {
    if (!(await page.evaluate(() => Boolean(window.axe)))) {
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    }
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await page.evaluate(() => localStorage.setItem('tnci.mock.executionSpeed', 'fast'))
  await button(/investigator_demo/).click()
  await button('Sign in').click()
  await heading('Dashboard').waitFor()

  // 1. Known SHA-256 vector & Tamil Unicode UTF-8 byte-size checks
  const cryptoChecks = await page.evaluate(async () => {
    const { computeSha256 } = await import('/src/services/mock/artifacts/integrity.ts')
    const { utf8ByteLength, safeDownloadFileName } = await import(
      '/src/services/mock/artifacts/serialization.ts'
    )
    const abcHash = await computeSha256('abc')
    const tamil = 'வணக்கம்'
    const tamilBytes = utf8ByteLength(tamil)
    const safeHtml = safeDownloadFileName('page.html', 'text/html')
    return { abcHash, tamilChars: tamil.length, tamilBytes, safeHtml }
  })
  assert.equal(
    cryptoChecks.abcHash,
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
  assert.ok(cryptoChecks.tamilBytes > cryptoChecks.tamilChars)
  assert.equal(cryptoChecks.safeHtml, 'page.html.txt')

  // 2. Evidence Repository UI
  await page.goto(origin + '/evidence')
  await heading('Evidence Repository').waitFor()
  await page.getByText(/SHA-256 hashes prove consistency/).waitFor()
  await axe('Evidence repository light')

  // 3. Execute INV-11 to produce new SHA-256 JSON artifacts
  await page.goto(origin + '/investigations/INV-11')
  await heading('INV-11').waitFor()
  await button('Start investigation').click()
  await button('Confirm & start').click()
  await page.waitForFunction(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    return db.investigations.find((i) => i.id === 'INV-11')?.status === 'completed'
  })

  const evId = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('tnci.mock.database')).data
    return db.evidence.find((e) => e.investigationId === 'INV-11' && e.artifactType === 'results')?.id
  })
  assert.ok(evId, 'Expected generated results summary artifact')

  // 4. Evidence Detail + Integrity Verification (match) + safe plain-text preview
  await page.goto(origin + `/evidence/${encodeURIComponent(evId)}`)
  await heading(evId).waitFor()
  await page.getByText('Safe plain-text content preview').waitFor()
  await axe('Evidence detail light')
  await button('Verify integrity').click()
  await page.getByText('SHA-256 digest matched stored metadata.').waitFor()

  // 5. Simulate tampering on an isolated copy (INV-0-E0) in LocalStorage & detect mismatch!
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const content = raw.data.contents.find((c) => c.id === 'INV-0-E0')
    content.text += ' TAMPERED'
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
  })
  await page.goto(origin + '/evidence/INV-0-E0')
  await heading('INV-0-E0').waitFor()
  await button('Verify integrity').click()
  await page.getByText(/Integrity mismatch detected/).waitFor()
  await page.locator('button:has-text("Download artifact"):disabled').waitFor()

  // 6. Integrity workspace: non-admin must NOT see Admin-only tamper demo
  await page.goto(origin + '/evidence/integrity')
  await heading('Evidence Integrity').waitFor()
  assert.equal(await page.getByText(/Disposable Tamper Demonstration/).count(), 0)
  await axe('Evidence integrity investigator light')

  // 7. Admin sees Disposable Tamper Demonstration & toggling 1-byte change shows mismatch
  await logout('Demo Ilan')
  await page.goto(origin + '/login')
  await button(/admin_demo/).click()
  await button('Sign in').click()
  await page.getByRole('heading', { name: /^(Dashboard|Evidence Integrity)$/, level: 1 }).waitFor()
  await page.goto(origin + '/evidence/integrity')
  await heading('Evidence Integrity').waitFor()
  await page.getByText(/Disposable Tamper Demonstration/).waitFor()
  await page.getByText('Hashes match — unmodified.').waitFor()
  await button('Simulate 1-byte modification').click()
  await page.getByText(/Mismatch detected — tampering caught by SHA-256/).waitFor()
  await button('Reset demonstration copy').click()
  await page.getByText('Hashes match — unmodified.').waitFor()
  await axe('Evidence integrity admin light')

  // 8. Dark theme & Tamil enlarged (115%) + 6 responsive widths
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  await axe('Evidence integrity dark')

  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({
        theme: 'light',
        language: 'ta',
        size: 115,
        reduced: true,
        sidebarCollapsed: false,
      }),
    )
  })
  await page.goto(origin + '/evidence')
  await heading('ஆதாரக் களஞ்சியம்').waitFor()
  await axe('Evidence repository Tamil enlarged')

  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    assert.ok(overflow <= 2, `Horizontal overflow ${overflow}px at width ${width}`)
  }

  assert.deepEqual(errors, [], 'Page errors detected')
  assert.deepEqual(
    requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:')),
    [],
    'External requests detected',
  )
  assert.deepEqual(
    requests.filter((u) => u.includes('/api/')),
    [],
    'Backend API requests detected',
  )

  console.log('PASS: all Phase 4.13 evidence repository, SHA-256, tamper demo and a11y checks passed!')
} finally {
  await browser.close()
}
