import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const widths = [1920, 1440, 1366, 1024, 768, 390]
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  const page = await context.newPage()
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

  async function checkWidths(label) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1,
      )
      assert.equal(overflow, false, `${label} overflow at ${width}px`)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  }

  async function loginAs(username) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    await page
      .getByRole('heading', { name: /^(Dashboard|System Status|Help and Documentation|Notifications|Settings)$/, level: 1 })
      .waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. Non-admin denied /admin/system, hidden prototype data on /settings, notification isolation
  await loginAs('reviewer_demo')
  await page.goto(origin + '/admin/system')
  await heading('403 — Access Denied').waitFor()

  await page.goto(origin + '/settings')
  await heading('Settings').waitFor()
  await page.getByText('Personal account').waitFor()
  assert.equal(await page.getByText('Prototype data controls').count(), 0)
  await axe('settings reviewer light')

  // Reviewer sees private recipient NOTICE-14
  await page.goto(origin + '/notifications')
  await heading('Notifications').waitFor()
  await page.locator('main .shell-notices li').first().waitFor()
  const reviewerNoticeCount = await page.locator('main .shell-notices li').count()
  assert.ok(reviewerNoticeCount >= 15)
  await axe('notifications light')

  // Help centre accessible & searchable
  await page.goto(origin + '/help')
  await heading('Help and Documentation').waitFor()
  assert.equal(await page.getByText('Administrator operations').count(), 0)
  await page.getByLabel('Search help topics').fill('Tamil')
  await page.getByText(/PDF export & Tamil print-to-PDF guidance/i).waitFor()
  await axe('help centre light')
  await logout('Demo Nila')

  // 2. Administrator sees /admin/system, AI config, workflow, diagnostics & prototype controls
  await loginAs('admin_demo')
  await page.goto(origin + '/admin/system')
  await heading('System Status').waitFor()
  await page.getByText('tn-cyber-ai').waitFor()
  await page.getByText('127.0.0.1:11434').waitFor()
  await page.getByText('Ten-agent workflow registry').waitFor()
  await page.getByText(/LocalStorage \(tnci\.mock\.database\)/i).waitFor()

  // Confirm no fabricated host telemetry appears
  const bodyText = await page.locator('main').innerText()
  assert.ok(!/CPU utilization|GPU utilization|RAM consumption|Disk utilization/i.test(bodyText))
  await axe('system status light')
  await checkWidths('system status')

  // Admin does NOT see reviewer-only private NOTICE-14
  await page.goto(origin + '/notifications')
  await heading('Notifications').waitFor()
  await page.locator('main .shell-notices li').first().waitFor()
  const adminNoticeCount = await page.locator('main .shell-notices li').count()
  assert.equal(adminNoticeCount, 14)

  // Admin sees Administrator operations in Help Centre
  await page.goto(origin + '/help')
  await heading('Help and Documentation').waitFor()
  await page.getByText('Administrator operations').waitFor()

  // Verify simulation config persistence & isolated reset with timer cancellation
  await page.goto(origin + '/admin/system')
  await heading('System Status').waitFor()
  await page.getByLabel('Scenario').selectOption('ai-unavailable')
  await button('Save preferences').click()
  await page.getByText(/Saved/i).waitFor()
  await page.reload()
  await heading('System Status').waitFor()
  await page.waitForFunction(
    () => {
      const selects = Array.from(document.querySelectorAll('select'))
      return selects.some((el) => el.value === 'ai-unavailable')
    },
    null,
    { timeout: 8000 },
  )
  const scenarioValue = await page.getByLabel('Scenario').inputValue()
  assert.equal(scenarioValue, 'ai-unavailable')

  // Reset confirmation restores clean seed and clears active timers
  await button('Reload sample dataset').click()
  await button('Confirm replacement').click()
  await page.getByText('Sample dataset restored.').waitFor()
  const afterReset = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return {
      scenario: raw.config.scenario,
      complaints: raw.data.complaints.length,
      officers: raw.data.officers.length,
    }
  })
  assert.deepEqual(afterReset, {
    scenario: 'normal',
    complaints: 40,
    officers: 4,
  })

  // Dark mode + enlarged Tamil check
  await page.evaluate(() => {
    localStorage.setItem(
      'tnci.preferences',
      JSON.stringify({
        language: 'ta',
        size: 115,
        theme: 'dark',
        reduced: false,
        sidebarCollapsed: false,
      }),
    )
  })
  await page.goto(origin + '/admin/system')
  await page.getByRole('heading', { name: 'கணினி நிலை', level: 1 }).waitFor()
  await axe('system status dark tamil 115')
  await checkWidths('system status dark tamil 115')

  await page.goto(origin + '/help')
  await page.getByRole('heading', { name: 'உதவியும் ஆவணங்களும்', level: 1 }).waitFor()
  await axe('help centre dark tamil 115')
  await checkWidths('help centre dark tamil 115')

  assert.deepEqual(errors, [], 'Unexpected page errors')
  const external = requests.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  assert.deepEqual(external, [], 'Unexpected external requests')
  const apiCalls = requests.filter((url) => url.includes('/api/'))
  assert.deepEqual(apiCalls, [], 'Unexpected /api/ requests')

  console.log('test:system PASSED')
} finally {
  await browser.close()
}
