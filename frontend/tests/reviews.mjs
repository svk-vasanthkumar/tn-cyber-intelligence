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

  async function loginAs(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page
      .getByRole('heading', { name: /^(Dashboard|Officer Review)$/, level: 1 })
      .waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. RBAC: Analyst & Investigator cannot access /reviews route
  await loginAs('investigator_demo')
  await page.goto(origin + '/reviews')
  await heading('403 — Access Denied').waitFor()

  // Self-review prohibition check at service level (investigator owns INV-8)
  const invSelfStatus = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.reviews.decide('INV-8', 'approved', 'Self approve attempt', {
        officerId: 'OFF-1',
      })
      return 200
    } catch (err) {
      return err.status
    }
  })
  assert.equal(invSelfStatus, 403)

  // 2. Administrator self-review prohibition check
  await logout('Demo Ilan')
  await loginAs('admin_demo')
  const adminSelfCheck = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const ts = new Date().toISOString()
    raw.data.investigations.push({
      id: 'INV-ADMIN-OWN',
      scope: { kind: 'complaint', complaintId: 'C-020' },
      status: 'completed',
      investigatorId: 'OFF-0',
      createdAt: ts,
      updatedAt: ts,
    })
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
    const { services } = await import('/src/services/index.ts')
    try {
      await services.reviews.decide(
        'INV-ADMIN-OWN',
        'approved',
        'Admin trying to self-approve',
        { officerId: 'OFF-0' },
      )
      return 200
    } catch (err) {
      return err.status
    }
  })
  assert.equal(adminSelfCheck, 403)

  // 3. Independent Reviewer workflow: queue, detail, checklist, integrity check, approve INV-8!
  await logout('Demo Aadhira')
  await loginAs('reviewer_demo')
  await page.goto(origin + '/reviews')
  await heading('Officer Review').waitFor()
  await page.getByText(/Human-in-the-loop verification queue/).waitFor()
  await axe('Review queue light')

  // Open INV-8 (seeded completed unreviewed case)
  await page.goto(origin + '/reviews/INV-8')
  await heading('Review Investigation: INV-8').waitFor()
  await axe('Review detail light')

  // Check manual checklist item + record approval (triggers fresh SHA-256 verification)
  await page.getByLabel(/Complaint and extracted indicator records inspected/).check()
  await page.getByLabel(/Officer remarks/).fill('Verified all synthetic artifacts and SHA-256 hashes.')
  await button('Confirm decision').click()
  await page.getByText('Officer review decision recorded.').waitFor()

  // Concurrent duplicate decision must return 409 Conflict!
  const dupStatus = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.reviews.decide('INV-8', 'rejected', 'Duplicate attempt', {
        officerId: 'OFF-2',
      })
      return 200
    } catch (err) {
      return err.status
    }
  })
  assert.equal(dupStatus, 409)

  // 4. Tampered evidence MUST block approval on INV-9 (409)
  const tamperBlock = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const ev = raw.data.evidence.find((e) => e.investigationId === 'INV-9')
    const content = raw.data.contents.find((c) => c.id === ev.contentReference)
    content.text += ' CORRUPTED'
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
    const { services } = await import('/src/services/index.ts')
    try {
      await services.reviews.decide('INV-9', 'approved', 'Should fail integrity', {
        officerId: 'OFF-2',
      })
      return 200
    } catch (err) {
      return err.status
    }
  })
  assert.equal(tamperBlock, 409)

  // Rejection allowed with remarks on INV-9 even with corrupted evidence
  const rejectRes = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const rev = await services.reviews.decide(
      'INV-9',
      'rejected',
      'Rejected due to evidence integrity mismatch.',
      { officerId: 'OFF-2' },
    )
    return rev.decision
  })
  assert.equal(rejectRes, 'rejected')

  // 5. Review history page
  await page.goto(origin + '/reviews/history')
  await heading('Review History').waitFor()
  await page.getByText(/Verified all synthetic artifacts/).waitFor()
  await axe('Review history light')

  // 6. Dark mode & Tamil enlarged (115%) + 6 responsive widths
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  await axe('Review history dark')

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
  await page.goto(origin + '/reviews')
  await heading('அலுவலர் ஆய்வு').waitFor()
  await axe('Review queue Tamil enlarged')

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

  console.log('PASS: all Phase 4.14 officer review workflow, self-review, integrity and a11y checks passed!')
} finally {
  await browser.close()
}
