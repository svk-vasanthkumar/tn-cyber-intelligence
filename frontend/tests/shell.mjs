import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const origin = 'http://127.0.0.1:5173'
const routes = [
  ['/dashboard', 'Dashboard'],
  ['/complaints', 'All Complaints'],
  ['/complaints/new', 'New Complaint'],
  ['/complaints/import', 'Bulk Import'],
  ['/intelligence/indicators', 'Digital Indicators'],
  ['/intelligence/correlation', 'Correlation Clusters'],
  ['/intelligence/graph', 'Relationship Graph'],
  ['/investigations', 'All Investigations'],
  ['/investigations/new', 'New Investigation'],
  ['/investigations/agents', 'AI Agent Monitor'],
  ['/investigations/risk', 'Risk Assessment'],
  ['/evidence', 'Evidence Repository'],
  ['/reviews', 'Officer Review'],
  ['/reports', 'Investigation Reports'],
  ['/admin/officers', 'Officer Management'],
  ['/admin/audit', 'Audit Logs'],
  ['/admin/system', 'System Status'],
  ['/settings', 'Settings'],
  ['/help', 'Help and Documentation'],
  ['/notifications', 'Notifications'],
  ['/access-denied', '403 — Access Denied'],
  ['/missing', 'Page not found'],
  ['/design-system', 'Design system'],
]
await mkdir('dist', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => requests.push(request.url()))
  page.setDefaultTimeout(7000)
  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })
  const theme = (mode) =>
    page.locator('html[data-theme="' + mode + '"]').waitFor()
  async function audit(label) {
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
      ).violations.map((issue) => ({
        id: issue.id,
        nodes: issue.nodes.map((node) => node.target),
      })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }
  await page.goto(origin)
  await heading('Officer sign-in').waitFor()
  await page
    .locator('main')
    .getByRole('button', { name: /admin_demo/ })
    .click()
  await button('Sign in').click()
  await heading('Dashboard').waitFor()
  assert.equal(new URL(page.url()).pathname, '/dashboard')
  assert.equal(await page.locator('dialog:visible').count(), 0)
  assert.equal(await page.evaluate(() => window.scrollY), 0)
  await audit('Dashboard light')
  await page.screenshot({ path: 'dist/shell-desktop.png' })
  for (const [path, title] of routes) {
    await page.goto(origin + path)
    await heading(title).waitFor()
  }
  await page.goto(origin + '/dashboard')
  const sidebar = page.locator('#desktop-sidebar')
  await sidebar
    .getByRole('link', { name: 'New Complaint', exact: true })
    .click()
  await heading('New Complaint').waitFor()
  assert.equal(
    await sidebar
      .getByRole('link', { name: 'New Complaint', exact: true })
      .getAttribute('aria-current'),
    'page',
  )
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await crumbs.getByRole('link', { name: 'All Complaints' }).click()
  await heading('All Complaints').waitFor()
  await button('Collapse sidebar').click()
  await page.reload()
  await button('Expand sidebar').waitFor()
  await sidebar.getByRole('link', { name: 'Dashboard', exact: true }).focus()
  await page.getByRole('tooltip', { name: 'Dashboard', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await button('Expand sidebar').click()
  await button('Demo Aadhira').click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await heading('Settings').waitFor()
  const main = page.locator('main')
  await main.getByRole('button', { name: 'Dark' }).click()
  await theme('dark')
  await audit('Settings dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await main.getByRole('button', { name: 'System' }).click()
  await theme('light')
  await main.getByRole('switch', { name: 'Reduce motion' }).check()
  await main.getByRole('button', { name: 'A+ · Larger text' }).click()
  await main.getByRole('button', { name: 'English · Language' }).click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await heading('அமைப்புகள்').waitFor()
  await page.reload()
  await heading('அமைப்புகள்').waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'ta')
  assert.equal(await page.locator('html').getAttribute('data-reduced'), 'true')
  assert.equal(
    await page.locator('html').evaluate((el) => el.style.fontSize),
    '115%',
  )
  await page.goto(origin + '/dashboard')
  await heading('முகப்புப் பலகை').waitFor()
  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
      0,
      'Overlap at ' + width,
    )
  }
  await audit('Enlarged Tamil mobile')
  await page.screenshot({ path: 'dist/shell-mobile.png' })
  await button('தமிழ் · மொழி').click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  const toggle = button('Open navigation')
  await toggle.click()
  const drawer = page.getByRole('dialog', { name: 'Workspace navigation' })
  await drawer.waitFor()
  assert.equal(
    await page.locator('body').evaluate((el) => getComputedStyle(el).overflow),
    'hidden',
  )
  await page.keyboard.press('Tab')
  assert.ok(await drawer.evaluate((el) => el.contains(document.activeElement)))
  await audit('Mobile navigation drawer')
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
  assert.ok(await toggle.evaluate((el) => document.activeElement === el))
  await toggle.click()
  await drawer.getByRole('link', { name: 'Evidence Repository' }).click()
  await heading('Evidence Repository').waitFor()
  await drawer.waitFor({ state: 'hidden' })
  await button(/^Notifications/).click()
  const notifications = page.getByRole('dialog', { name: 'Notifications' })
  await notifications
    .getByRole('button', { name: 'Mark as read', exact: true })
    .first()
    .click()
  await notifications.getByText('2 unread', { exact: true }).waitFor()
  await notifications.getByRole('switch', { name: 'Show unread only' }).check()
  await notifications.getByRole('button', { name: 'Mark all as read' }).click()
  await notifications.getByText('No notifications to show').waitFor()
  await notifications
    .getByRole('link', { name: 'View all notifications' })
    .click()
  await heading('Notifications').waitFor()
  await page.locator('main').getByText('0 unread', { exact: true }).waitFor()
  await page
    .locator('main')
    .getByRole('link', { name: 'Illustrative investigation report prepared' })
    .first()
    .click()
  await heading('Investigation Reports').waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual(
    requests.filter(
      (url) => !url.startsWith(origin + '/') || url.includes('/api/'),
    ),
    [],
  )
  console.log(
    'PASS: all registered routes and wildcard, sidebar, breadcrumbs, profile, notifications, settings, mobile focus, six widths, no API or external requests',
  )
} finally {
  await browser.close()
}
