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

  async function loginAs(username, password = null) {
    await page.goto(origin + '/login')
    await heading('Officer sign-in').waitFor()
    if (password === null) {
      await button(new RegExp(username)).click()
    } else {
      await page.getByRole('textbox', { name: /username/i }).fill(username)
      await page.getByLabel('Password', { exact: true }).fill(password)
    }
    await button('Sign in').click()
    await page
      .getByRole('heading', { name: /^(Dashboard|Officer Management|Role & Permission Matrix)$/, level: 1 })
      .waitFor()
  }

  async function logout(name) {
    await button(name).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await heading('Officer sign-in').waitFor()
  }

  // 1. Non-admin denied on routes and direct service mutation
  await loginAs('investigator_demo')
  await page.goto(origin + '/admin/officers')
  await heading('403 — Access Denied').waitFor()
  await page.goto(origin + '/admin/officers/new')
  await heading('403 — Access Denied').waitFor()
  await page.goto(origin + '/admin/permissions')
  await heading('403 — Access Denied').waitFor()

  const deniedStatus = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    try {
      await services.officers.setActive('OFF-3', false, { officerId: 'OFF-1' })
      return 200
    } catch (err) {
      return err.status
    }
  })
  assert.equal(deniedStatus, 403)
  await logout('Demo Ilan')

  // 2. Administrator access, officer creation, duplicate & invalid role checks
  await loginAs('admin_demo')
  await page.goto(origin + '/admin/officers')
  await heading('Officer Management').waitFor()
  await axe('admin officers light')
  await checkWidths('admin officers')

  // Dashboard reconciliation
  const officerCount = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return raw.data.officers.length
  })
  assert.equal(officerCount, 4)

  // Self-deactivation, self-demotion, last-admin protection & invalid role checks
  const policyChecks = await page.evaluate(async () => {
    const { services } = await import('/src/services/index.ts')
    const out = {}
    try {
      await services.officers.setActive('OFF-0', false, { officerId: 'OFF-0' })
      out.selfDeactivate = 200
    } catch (err) {
      out.selfDeactivate = err.status
    }
    try {
      await services.officers.changeRole('OFF-0', 'analyst', {
        officerId: 'OFF-0',
      })
      out.selfDemote = 200
    } catch (err) {
      out.selfDemote = err.status
    }
    try {
      await services.officers.create(
        {
          username: 'admin_demo',
          name: 'Dup Admin',
          role: 'analyst',
          active: true,
        },
        { officerId: 'OFF-0' },
      )
      out.duplicate = 200
    } catch (err) {
      out.duplicate = err.status
    }
    try {
      await services.officers.create(
        {
          username: 'bad_role_user',
          name: 'Bad Role',
          role: 'superadmin',
          active: true,
        },
        { officerId: 'OFF-0' },
      )
      out.invalidRole = 200
    } catch (err) {
      out.invalidRole = err.status
    }
    return out
  })
  assert.deepEqual(policyChecks, {
    selfDeactivate: 403,
    selfDemote: 403,
    duplicate: 409,
    invalidRole: 422,
  })

  // Create new officer via UI with strong 14+ char passphrase
  const secretPass = 'SyntheticPassphrase#2026'
  const resetPass = 'UpdatedPassphrase#2026!'
  await page.goto(origin + '/admin/officers/new')
  await heading('Create Officer').waitFor()
  await axe('admin officer create light')
  await page.getByLabel(/Username/i).fill('demo.kavya')
  await page.getByLabel(/Display name/i).fill('Demo Kavya')
  await page.getByLabel(/^Role/i).selectOption('investigator')
  await page.getByLabel(/Initial passphrase/i).fill(secretPass)
  await page.getByLabel(/Confirm passphrase/i).fill(secretPass)
  await button('Create officer').click()
  await page.getByText(/Created synthetic officer Demo Kavya/i).waitFor()

  // Verify zero plaintext credentials in LocalStorage and audit logs
  const storageCheck = await page.evaluate((secret) => {
    const raw = localStorage.getItem('tnci.mock.database')
    const parsed = JSON.parse(raw)
    const created = parsed.data.officers.find((o) => o.username === 'demo.kavya')
    return {
      containsPlaintext: raw.includes(secret),
      hasHash: Boolean(created?.credentialHash && created?.credentialSalt),
      scheme: created?.credentialScheme,
      auditContainsSecret: JSON.stringify(parsed.data.audit).includes(secret),
      createdId: created?.id,
    }
  }, secretPass)
  assert.equal(storageCheck.containsPlaintext, false)
  assert.equal(storageCheck.hasHash, true)
  assert.equal(storageCheck.scheme, 'pbkdf2-sha256')
  assert.equal(storageCheck.auditContainsSecret, false)

  // Public service projection must strip credential fields
  const publicFieldsCheck = await page.evaluate(async (id) => {
    const { services } = await import('/src/services/index.ts')
    const off = await services.officers.get(id)
    return {
      hasHash: 'credentialHash' in off,
      hasSalt: 'credentialSalt' in off,
    }
  }, storageCheck.createdId)
  assert.deepEqual(publicFieldsCheck, { hasHash: false, hasSalt: false })

  // Edit officer profile
  await page.goto(origin + `/admin/officers/${storageCheck.createdId}/edit`)
  await heading('Edit Officer Profile').waitFor()
  await page.getByLabel(/Display name/i).fill('Demo Kavya Updated')
  await button('Save preferences').click()
  await heading('Demo Kavya Updated').waitFor()
  await axe('admin officer detail light')

  // Role change dialog with permission diff
  await button('Change role').click()
  await page.getByLabel('New role').selectOption('reviewer')
  await button('Confirm role change').click()
  await page.getByText(/Updated role for demo\.kavya/i).waitFor()

  // Password reset dialog
  await button('Reset password').click()
  await page.getByLabel(/New passphrase/i).fill(resetPass)
  await page.getByLabel(/Confirm passphrase/i).fill(resetPass)
  await button('Reset passphrase').click()
  await page.getByText(/Reset passphrase for demo\.kavya/i).waitFor()

  // Check permissions matrix page
  await page.goto(origin + '/admin/permissions')
  await heading('Role & Permission Matrix').waitFor()
  await axe('admin permissions matrix')

  // Check historical investigation preservation when deactivating OFF-1
  await page.goto(origin + '/admin/officers/OFF-1')
  await heading('Demo Ilan').waitFor()
  await button('Deactivate').click()
  await button('Confirm deactivation').click()
  await page.getByText(/Deactivated officer investigator_demo/i).waitFor()

  const preservedCheck = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    return {
      off1Active: raw.data.officers.find((o) => o.id === 'OFF-1')?.active,
      invCount: raw.data.investigations.filter((i) => i.investigatorId === 'OFF-1').length,
      reviewCount: raw.data.reviews.length,
    }
  })
  assert.equal(preservedCheck.off1Active, false)
  assert.ok(preservedCheck.invCount >= 10)
  assert.equal(preservedCheck.reviewCount, 8)

  // Verify inactive login rejected & old password rejected & new password works
  await logout('Demo Aadhira')
  await page.goto(origin + '/login')
  await heading('Officer sign-in').waitFor()
  await page.getByRole('textbox', { name: /username/i }).fill('investigator_demo')
  await page.getByLabel('Password', { exact: true }).fill('Demo@123')
  await button('Sign in').click()
  await page.getByText(/disabled/i).waitFor()

  // Old password rejected for demo.kavya
  await page.getByRole('textbox', { name: /username/i }).fill('demo.kavya')
  await page.getByLabel('Password', { exact: true }).fill(secretPass)
  await button('Sign in').click()
  await page.getByText(/not accepted/i).waitFor()

  // New password succeeds
  await page.getByLabel('Password', { exact: true }).fill(resetPass)
  await button('Sign in').click()
  await heading('Dashboard').waitFor()
  await logout('Demo Kavya Updated')

  // Last-admin protection test via two simultaneous admin contexts
  await loginAs('admin_demo')
  const lastAdminCheck = await page.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    raw.data.officers.push({
      id: 'OFF-TEMP-ADMIN',
      username: 'temp_admin',
      name: 'Temp Admin',
      role: 'administrator',
      active: true,
      sessionVersion: 0,
    })
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
    const { services } = await import('/src/services/index.ts')
    // Deactivating temp_admin succeeds while OFF-0 remains active
    await services.officers.setActive('OFF-TEMP-ADMIN', false, {
      officerId: 'OFF-0',
    })
    // Now OFF-0 is the sole active admin; demote/deactivate blocked even via policy
    const { assertCanChangeActiveStatus, assertCanChangeRole } = await import(
      '/src/services/mock/officers/accountPolicy.ts'
    )
    const after = JSON.parse(localStorage.getItem('tnci.mock.database')).data.officers
    const admin0 = after.find((o) => o.id === 'OFF-0')
    let deactStatus = 200
    let demoteStatus = 200
    try {
      assertCanChangeActiveStatus(after, admin0, false, 'OTHER')
    } catch (e) {
      deactStatus = e.status
    }
    try {
      assertCanChangeRole(after, admin0, 'analyst', 'OTHER')
    } catch (e) {
      demoteStatus = e.status
    }
    return { deactStatus, demoteStatus }
  })
  assert.deepEqual(lastAdminCheck, { deactStatus: 409, demoteStatus: 409 })

  // Session invalidation when an active user's accountVersion bumps
  const sessionJson = await page.evaluate(() => sessionStorage.getItem('tnci.mock.session'))
  const tab2 = await context.newPage()
  await tab2.goto(origin + '/login')
  await tab2.evaluate((raw) => {
    sessionStorage.setItem('tnci.mock.session', raw)
  }, sessionJson)
  await tab2.goto(origin + '/admin/officers')
  await tab2.getByRole('heading', { name: 'Officer Management', level: 1 }).waitFor()
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tnci.mock.database'))
    const a = raw.data.officers.find((o) => o.id === 'OFF-0')
    a.sessionVersion = (a.sessionVersion ?? 0) + 1
    localStorage.setItem('tnci.mock.database', JSON.stringify(raw))
    window.dispatchEvent(new StorageEvent('storage', { key: 'tnci.mock.database' }))
  })
  await tab2.reload()
  await tab2.getByRole('heading', { name: 'Officer sign-in', level: 1 }).waitFor()
  await tab2.close()

  // Dark mode + Enlarged Tamil check
  await loginAs('admin_demo')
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
  await page.goto(origin + '/admin/officers')
  await page.getByRole('heading', { name: 'அதிகாரி மேலாண்மை', level: 1 }).waitFor()
  await axe('admin officers dark tamil 115')
  await checkWidths('admin officers dark tamil 115')

  assert.deepEqual(errors, [], 'Unexpected page errors')
  const external = requests.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  assert.deepEqual(external, [], 'Unexpected external requests')
  const apiCalls = requests.filter((url) => url.includes('/api/'))
  assert.deepEqual(apiCalls, [], 'Unexpected /api/ requests')

  console.log('test:admin PASSED')
} finally {
  await browser.close()
}
