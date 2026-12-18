import assert from 'node:assert/strict'
import { base, launch, settle } from './browser.mjs'

const { page, browser, check } = await launch()
const pages = ['', 'lab/', 'mesh/', 'play/', 'bench/']
const names = ['工作台', '实战示例', '联动沙盘', '游乐场', '性能测试']
const bad = []
page.setDefaultTimeout(8000)
page.on('response', response => {
  const url = response.url()
  if (url.startsWith('http') && (!url.startsWith(base) || response.status() >= 400)) {
    bad.push([response.status(), url])
  }
})
page.on('requestfailed', req => {
  if (req.failure().errorText !== 'net::ERR_ABORTED') bad.push([req.failure(), req.url()])
})

try {
  for (const [i, path] of pages.entries()) {
    await page.goto(base + path)
    await settle(page)
    const nav = page.locator('#site-links a')
    assert.deepEqual(await nav.allTextContents(), names)
    assert.deepEqual(await nav.evaluateAll(list => list.map(a => a.href)), pages.map(p => base + p))
    assert.equal(await page.locator('[aria-current="page"]').innerText(), names[i])
    for (const width of [1440, 1240, 1080, 961, 960, 768, 540, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      const layout = await page.evaluate(() => {
        const bar = document.querySelector('.topbar')
        const code = document.getElementById('code')
        return {
          height: bar.offsetHeight, width: bar.scrollWidth, doc: document.documentElement.scrollWidth,
          codeHeight: code?.clientHeight
        }
      })
      assert.equal(layout.height, 56)
      assert.equal(layout.doc, width, path + width)
      assert.equal(layout.width, width, path + width)
      if (layout.codeHeight) assert.ok(layout.codeHeight >= 240)
    }
    await page.locator('.nav-toggle').click()
    await page.locator('#site-links:popover-open').waitFor()
    const next = (i + 1) % pages.length
    await nav.nth(next).click()
    await page.waitForURL(base + pages[next])
    await page.setViewportSize({ width: 1440, height: 900 })
    await settle(page)
    assert.ok(await page.locator('#site-links').isVisible())
  }

  await page.goto(base + '?virtual')
  await page.locator('tbody[data-window="virtual"] tr').first().waitFor()
  await page.goto(base + 'bench/report/')
  await page.waitForFunction(() => document.getElementById('median').innerText.length > 0)
  await page.goto(base + 'bench/')
  await page.locator('#run').click()
  await page.locator('#run:enabled').waitFor({ timeout: 40000 })
  assert.equal(await page.locator('#results tr').count(), 9)
  assert.equal(await page.locator('#results [data-state="failed"]').count(), 0)
  assert.equal(await page.locator('#active').innerText(), '0')
  assert.deepEqual(bad, [])
  check()
  console.log(pages.length + ' 页互链、9 种屏宽、窄屏菜单、按需列表、报告、九项跑分通过，无 404 或越出站点的请求', base)
} finally { await browser.close() }
