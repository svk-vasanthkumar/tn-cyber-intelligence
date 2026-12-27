import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const requests = [],
    errors = []
  page.on('request', (request) => requests.push(request.url()))
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(8000)
  const heading = (name) =>
    page.getByRole('heading', { name, level: 1, exact: true })
  const button = (name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' })
  const go = (path) => page.goto(origin + path)
  const loggedOut = () => heading('Officer sign-in').waitFor()
  const key = 'tnci.mock.session'
  const changeDb = (operation, value) =>
    page.evaluate(
      ({ operation, value }) => {
        const key = 'tnci.mock.database'
        const state = JSON.parse(localStorage.getItem(key))
        const row = state.data.officers.find((row) => row.id === value?.id)
        if (operation === 'scenario') state.config = value
        if (operation === 'active') row.active = value.active
        if (operation === 'role') row.role = value.role
        if (operation === 'ownReview')
          state.data.investigations.find(
            (i) => i.id === 'INV-8',
          ).investigatorId = value
        if (operation === 'delete') {
          state.data.officers = state.data.officers.filter(
            (row) => row.id !== value.id,
          )
          state.data.audit = state.data.audit.filter(
            (row) => row.actorId !== value.id,
          )
          for (const notice of state.data.notifications)
            if (notice.readBy)
              notice.readBy = notice.readBy.filter((id) => id !== value.id)
        }
        const before = localStorage.getItem(key)
        localStorage.setItem(key, JSON.stringify(state))
        return before
      },
      { operation, value },
    )
  async function login(username, destination) {
    await button(new RegExp(username)).click()
    await button('Sign in').click()
    try {
      await heading(destination).waitFor()
    } catch (error) {
      console.error(
        'Expected',
        destination,
        'at',
        page.url(),
        await page.locator('main').innerText(),
      )
      throw error
    }
  }
  async function logout(name, action = 'Sign out') {
    await button(name).click()
    await page.getByRole('menuitem', { name: action, exact: true }).click()
    await loggedOut()
  }
  async function axe(label) {
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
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
        nodes: v.nodes.map((n) => n.target),
      })),
    )
    assert.deepEqual(violations, [], label)
    console.log(label + ' axe violations: 0')
  }
  const path = () => new URL(page.url()).pathname
  await go('/')
  await loggedOut()
  assert.equal(path(), '/login')
  await axe('Login light')
  await button('Dark').click()
  await page.locator('html[data-theme=dark]').waitFor()
  await axe('Login dark')
  await button('English · Language').click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await heading('அலுவலர் உள்நுழைவு').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  )
  await axe('Tamil mobile login')
  await button('தமிழ் · மொழி').click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await heading('Officer sign-in').waitFor()
  await page.setViewportSize({ width: 1366, height: 900 })
  await button('Sign in').click()
  await page.getByText('Enter an officer username.', { exact: true }).waitFor()
  await page.getByText('Enter a password.', { exact: true }).waitFor()
  await page.getByLabel('Officer username').fill('unknown_demo')
  await page.getByLabel('Password', { exact: true }).fill('wrong')
  await button('Sign in').click()
  await page.getByText('Demo sign-in details were not accepted.').waitFor()
  assert.equal(
    await page.getByLabel('Officer username').inputValue(),
    'unknown_demo',
  )
  await button(/admin_demo/).click()
  await page.getByLabel('Password', { exact: true }).fill('wrong')
  await button('Sign in').click()
  await page.getByText('Demo sign-in details were not accepted.').waitFor()
  await go('/admin/audit')
  await loggedOut()
  await login('analyst_demo', 'Dashboard')
  assert.equal(path(), '/dashboard')
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' })
  assert.equal(await nav.getByRole('link', { name: 'Audit Logs' }).count(), 0)
  assert.equal(
    await nav.getByRole('link', { name: 'New Complaint' }).count(),
    0,
  )
  await go('/admin/audit')
  await heading('403 — Access Denied').waitFor()
  await axe('Access denied')
  await go('/settings')
  await heading('Settings').waitFor()
  assert.equal(
    await page.getByRole('heading', { name: 'Prototype Data' }).count(),
    0,
  )
  const denied = await page.evaluate(async () => {
    const url = '/src/services/index.ts'
    const { services: s } = await import(url)
    return Promise.all(
      [
        () => s.prototype.reset('seed', true),
        () => s.prototype.configure({ latencyMs: 0, scenario: 'normal' }),
        () => s.audit.list(undefined, { officerId: 'OFF-0' }),
        () => s.notifications.get('NOTICE-14'),
      ].map(async (action) => {
        try {
          await action()
          return 200
        } catch (error) {
          return error.status
        }
      }),
    )
  })
  assert.deepEqual(denied, [403, 403, 403, 404])
  await logout('Demo Yazhan', 'Switch demo account')
  await go('/complaints/new')
  await loggedOut()
  await login('investigator_demo', 'New Complaint')
  assert.equal(path(), '/complaints/new')
  assert.equal(
    await nav.getByRole('link', { name: 'Officer Review' }).count(),
    0,
  )
  const self = await page.evaluate(async () => {
    const url = '/src/services/index.ts'
    try {
      await (
        await import(url)
      ).services.reviews.decide('INV-8', 'approved', 'Synthetic decision', {
        officerId: 'OFF-1',
      })
      return 200
    } catch (error) {
      return error.status
    }
  })
  assert.equal(self, 403)
  await page.reload()
  await heading('New Complaint').waitFor()
  await logout('Demo Ilan')
  await page.goBack()
  await loggedOut()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  await go('/reviews')
  await loggedOut()
  await login('reviewer_demo', 'Officer Review')
  assert.equal(
    await nav.getByRole('link', { name: 'New Investigation' }).count(),
    0,
  )
  await go('/notifications')
  await heading('Notifications').waitFor()
  const reviewerChecks = await page.evaluate(async () => {
    const url = '/src/services/index.ts'
    const { services: s } = await import(url)
    const notice = await s.notifications.get('NOTICE-14')
    try {
      await s.reviews.decide('INV-11', 'returned', 'Queued', {
        officerId: 'OFF-2',
      })
      return [notice.id, 200]
    } catch (error) {
      return [notice.id, error.status]
    }
  })
  assert.deepEqual(reviewerChecks, ['NOTICE-14', 409])
  await logout('Demo Nila')
  await go('/dashboard')
  await loggedOut()
  await changeDb('active', { id: 'OFF-1', active: false })
  await button(/investigator_demo/).click()
  await button('Sign in').click()
  await page.getByText('This demonstration account is disabled.').waitFor()
  await changeDb('active', { id: 'OFF-1', active: true })
  await changeDb('scenario', { latencyMs: 1500, scenario: 'normal' })
  await button(/admin_demo/).click()
  await page.getByRole('checkbox', { name: 'Remember username' }).check()
  await button('Sign in').click()
  await page.locator('form button[type=submit][disabled]').waitFor()
  await heading('Dashboard').waitFor()
  await axe('Authenticated workspace')
  const saved = await page.evaluate((key) => sessionStorage.getItem(key), key)
  assert.ok(
    saved && !saved.includes('Demo@123') && !saved.includes('administrator'),
  )
  await changeDb('role', { id: 'OFF-0', role: 'analyst' })
  await page.reload()
  await heading('Dashboard').waitFor()
  assert.equal(await nav.getByRole('link', { name: 'Audit Logs' }).count(), 0)
  await changeDb('role', { id: 'OFF-0', role: 'administrator' })
  await page.reload()
  await heading('Dashboard').waitFor()
  await nav.getByRole('link', { name: 'Audit Logs' }).waitFor()
  await changeDb('ownReview', 'OFF-0')
  const ownerDenied = await page.evaluate(async () => {
    const url = '/src/services/index.ts'
    try {
      await (
        await import(url)
      ).services.reviews.decide('INV-8', 'approved', 'Same officer', {
        officerId: 'OFF-0',
      })
      return 200
    } catch (error) {
      return error.status
    }
  })
  assert.equal(ownerDenied, 403)
  await changeDb('ownReview', 'OFF-1')
  await changeDb('scenario', { latencyMs: 0, scenario: 'internal' })
  await logout('Demo Aadhira')
  assert.equal(
    await page.getByLabel('Officer username').inputValue(),
    'admin_demo',
  )
  assert.equal(
    await page.getByLabel('Password', { exact: true }).inputValue(),
    '',
  )
  assert.equal(
    await page.evaluate((key) => sessionStorage.getItem(key), key),
    null,
  )
  await button(/admin_demo/).click()
  await button('Sign in').click()
  await page.getByText('The mock operation could not be completed.').waitFor()
  await changeDb('scenario', { latencyMs: 0, scenario: 'unavailable' })
  await button('Sign in').click()
  await page.getByText('Mock storage or service is unavailable.').waitFor()
  await button('Administrator simulation recovery').click()
  await heading('Dashboard').waitFor()
  await go('/settings')
  await page
    .getByRole('heading', { name: 'Prototype Data', level: 2 })
    .waitFor()
  await page.getByLabel('Simulated scenario').selectOption('normal')
  await button('Save preferences').click()
  await page.getByText('Simulation settings saved.').waitFor()
  await button('Expire demo session').click()
  await heading('Session Expired').waitFor()
  await page.getByRole('link', { name: 'Sign in again' }).click()
  await loggedOut()
  await login('admin_demo', 'Settings')
  await page.addInitScript((key) => {
    const mode=sessionStorage.getItem('test.invalidateOnLoad')
    if(!mode)return
    sessionStorage.removeItem('test.invalidateOnLoad')
    if(mode==='malformed')sessionStorage.setItem(key,'malformed')
    else {
      const record=JSON.parse(sessionStorage.getItem(key))
      record.createdAt=Date.now()-(mode==='idle'?31:481)*60_000
      record.lastActivityAt=mode==='idle'?record.createdAt:Date.now()
      sessionStorage.setItem(key,JSON.stringify(record))
    }
  }, key)
  await page.evaluate(() =>
    sessionStorage.setItem('test.invalidateOnLoad', 'malformed'),
  )
  await page.reload()
  await loggedOut()
  await page
    .getByText('The stored session could not be restored.', { exact: false })
    .waitFor()
  await login('admin_demo', 'Settings')
  for(const mode of ['idle','absolute']){
    await page.evaluate(mode=>sessionStorage.setItem('test.invalidateOnLoad',mode),mode)
    await page.reload()
    await heading('Session Expired').waitFor()
    await page.getByRole('link',{name:'Sign in again'}).click()
    await loggedOut()
    await login('admin_demo','Settings')
  }
  await go('/dashboard')
  await heading('Dashboard').waitFor()
  const backup = await changeDb('delete', { id: 'OFF-0' })
  await page.reload()
  await loggedOut()
  await page.evaluate(
    (raw) => localStorage.setItem('tnci.mock.database', raw),
    backup,
  )
  await login('admin_demo', 'Dashboard')
  const log = await page.evaluate(() => {
    const raw = localStorage.getItem('tnci.mock.database')
    return {
      events: JSON.parse(raw).data.audit,
      safe:
        !raw.includes('Demo@123') &&
        !raw.includes(
          JSON.parse(sessionStorage.getItem('tnci.mock.session')).id,
        ),
    }
  })
  assert.ok(log.safe)
  for (const [action, actor] of [
    ['login', 'OFF-0'],
    ['login-disabled', 'OFF-1'],
    ['route-denied', 'OFF-3'],
    ['switch-account', 'OFF-3'],
    ['logout', 'OFF-0'],
    ['expired', 'OFF-0'],
    ['login-recovery', 'OFF-0'],
  ]) {
    assert.ok(
      log.events.some((row) => row.action === action && row.actorId === actor),
      action,
    )
  }
  assert.ok(log.events.some((row) => row.action === 'invalid-session'))
  await go('/settings')
  await page
    .getByRole('heading', { name: 'Prototype Data', level: 2 })
    .waitFor()
  await button('Reload sample dataset').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm replacement' })
    .click()
  await page.getByText('Sample dataset restored.').waitFor()
  await page.reload()
  await heading('Settings').waitFor()
  await page
    .getByRole('heading', { name: 'Prototype Data', level: 2 })
    .waitFor()
  await changeDb('active', { id: 'OFF-0', active: false })
  await page.reload()
  await loggedOut()
  assert.deepEqual(errors, [])
  assert.deepEqual(
    requests.filter(
      (url) => !url.startsWith(origin + '/') || url.includes('/api/'),
    ),
    [],
  )
  console.log(
    'PASS: access and redirects, four accounts, login errors, session lifecycle, role and service checks, review rules, notifications, reset, audit, preferences, bilingual responsive pages, and no API requests',
  )
} finally {
  await browser.close()
}
