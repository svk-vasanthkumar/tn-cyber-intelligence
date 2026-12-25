import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
await mkdir('dist', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const errors = [],
    requests = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message)
  })
  page.on('request', (r) => requests.push(r.url()))
  page.setDefaultTimeout(6500)
  const by = (name) => page.getByRole('button', { name, exact: true })
  const findings = []
  async function audit(name) {
    if (!(await page.evaluate(() => !!window.axe)))
      await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    const issues = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
          },
        })
      ).violations.map((issue) => [
        issue.id,
        issue.nodes
          .slice(0, 3)
          .map((node) => [node.target, node.failureSummary]),
      ]),
    )
    console.log(name + ' axe violations:', JSON.stringify(issues))
    findings.push(...issues)
  }
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'dist/' + name + '.png' })
  }
  await page.goto('http://127.0.0.1:5173/', {
    waitUntil: 'networkidle',
    timeout: 30000,
  })
  await page.locator('#palette').waitFor()
  assert.equal(new URL(page.url()).pathname, '/design-system')
  const root = page.locator('html')
  const pref = async (key, v) => {
    await page.locator('html[' + key + '="' + v + '"]').waitFor()
  }
  const sizes = async () => {
    for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => document.fonts.ready)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )
      assert.equal(overflow, 0, 'Viewport overflow at ' + width)
    }
    await page.setViewportSize({ width: 1440, height: 960 })
  }
  await sizes()
  assert.equal(await root.getAttribute('data-theme'), 'light')
  await shot('desktop')
  await page.locator('.swatch').first().click()
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    '#12345B',
  )
  await by('Close').click()
  await by('Dark').click()
  await pref('data-theme', 'dark')
  assert.equal(
    await page.locator('.swatch code').first().textContent(),
    '#93C5FD',
  )
  await page.mouse.move(0, 0)
  await shot('dark')
  await audit('English dark')
  await page.reload()
  await page.locator('#palette').waitFor()
  await pref('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await by('System').click()
  await pref('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await pref('data-theme', 'dark')
  await by('Light').click()
  await pref('data-theme', 'light')
  await by('Accessibility').click()
  await page.getByRole('switch', { name: 'Reduce motion' }).check()
  await audit('Preferences dialog')
  await page.keyboard.press('Escape')
  await by('A+ · Larger text').click()
  await audit('English light')
  assert.equal(await page.locator('section').count(), 11)
  await by('English · Language').click()
  await page.getByRole('menuitem', { name: 'தமிழ்' }).click()
  await page.locator('html[lang=ta]').waitFor()
  await page.reload()
  await page.locator('#palette').waitFor()
  assert.equal(await root.getAttribute('lang'), 'ta')
  assert.equal(await root.getAttribute('data-reduced'), 'true')
  assert.equal(await root.evaluate((el) => el.style.fontSize), '115%')
  await sizes()
  await shot('tamil')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile')
  await audit('Tamil enlarged mobile')
  await by('தமிழ் · மொழி').click()
  await page.getByRole('menuitem', { name: 'English' }).click()
  await by('A · Default text size').click()
  await shot('english-mobile')
  await page.setViewportSize({ width: 1366, height: 820 })
  await by('Validate form').click()
  assert.equal(await page.locator('form [aria-invalid=true]').count(), 5)
  await page.locator('[name=reference]').fill('DEMO')
  await page.locator('[name=category]').selectOption('phishing')
  await page.locator('[name=password]').fill('fictional example')
  await by('Show passphrase').click()
  assert.equal(
    await page.locator('[name=password]').getAttribute('type'),
    'text',
  )
  await page.locator('[name=note]').fill('synthetic test')
  await page.locator('[name=consent]').check()
  await by('Validate form').click()
  await page.locator('form .success').waitFor()
  await page.locator('form button[type=reset]').click()
  assert.equal(await page.locator('[name=reference]').inputValue(), '')
  await page.locator('.toast').waitFor()
  await page.locator('.toast button').click()
  const search = page.getByPlaceholder('Search ID or category')
  await search.fill('TN-DEMO-009')
  assert.equal(await page.locator('tbody tr').count(), 1)
  await search.fill('missing')
  await page.getByText('No matching records').waitFor()
  await search.clear()
  await by('Next page').click()
  assert.ok((await page.locator('tbody').innerText()).includes('TN-DEMO-005'))
  await page.locator('#table select').selectOption('pending')
  assert.ok((await page.locator('tbody').innerText()).includes('Pending'))
  await page.locator('#table').scrollIntoViewIfNeeded()
  await shot('table')
  await page.locator('#table select').selectOption('resolved')
  assert.equal(await page.locator('tbody tr').count(), 2)
  await page.locator('#table select').selectOption('')
  await by('Open modal').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  assert.ok(
    await by('Open modal').evaluate((el) => el === document.activeElement),
  )
  await by('Open drawer').click()
  await page.locator('dialog.drawer[open]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#overlays').getByText('Remove', { exact: true }).click()
  await page.getByRole('dialog').getByText('Remove', { exact: true }).click()
  await page.locator('#overlays').getByText('Restore item').click()
  await page.getByRole('tab').first().focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(
    await page.getByRole('tab').last().getAttribute('aria-selected'),
    'true',
  )
  await by('Advance').click()
  assert.equal(await page.locator('progress').getAttribute('value'), '60')
  await by('Try again').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'synthetic.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('demo'),
    })
  await page.getByText('synthetic.txt', { exact: false }).waitFor()
  await page.locator('#files button').last().click()
  await by('More actions').click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.locator('.toast').waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual(findings, [])
  assert.deepEqual(
    requests.filter(
      (url) =>
        !url.startsWith('http://127.0.0.1:5173/') || url.includes('/api/'),
    ),
    [],
  )
  console.log(
    'PASS: 11 sections, themes, bilingual persistence, 6 widths, copy, forms, table, overlays, tab keyboard, menu, progress, files, no API or external requests',
  )
} finally {
  await browser.close()
}
