// Run the probe as an external module so the page itself is subject to script-src.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { base, launch } from './browser.mjs'

const { page, browser, cdp, check } = await launch()
try {
  const source = readFileSync(new URL('cold-probe.js', import.meta.url), 'utf8')
  await page.route(base + '__cold__/index.html', route => route.fulfill({
    contentType: 'text/html',
    headers: { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; img-src data:; base-uri 'none'" },
    body: '<!doctype html><meta charset=utf-8><link rel=icon href="data:,"><main></main><script type=module src="./probe.js"></script>'
  }))
  await page.route(base + '__cold__/probe.js', route => route.fulfill({ contentType: 'text/javascript', body: source }))
  await page.goto(base + '__cold__/index.html')
  check()
  await page.waitForFunction(() => window.audit, null, { timeout: 10000 })
  const report = await page.evaluate(() => window.audit)
  check()
  assert.equal(report.rows, 10000)
  assert.equal(report.cells, 30000)
  assert.equal(report.subscriptions, 10002) // list owner, iteration, one live observer per row
  assert.equal(report.batches, 1)
  assert.equal(report.clones, 10000)
  assert.equal(report.walkers + report.attributeScans + report.indexDescriptors, 0)
  assert.equal(report.warmDescriptors, 0, '预热后重复读取普通字段不应再次查询描述符')
  assert.equal(report.changed, 1)
  assert.equal(report.textSets, 0, '挂载普通文本时不应分配逐槽依赖集合')
  assert.equal(report.refreshSets, 0, '普通文本更新不应新建依赖集合')
  assert.equal(report.after, 0)
  assert.deepEqual(report.violations, [])
  await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('HeapProfiler.collectGarbage')
  const retained = await page.evaluate(() => {
    const held = !!window.replacement.first.deref()
    window.replacement.stop()
    return held
  })
  assert.equal(retained, false, '同键改用原生行后，旧模板节点仍被引用')
  console.log('严格 CSP 下万行挂载、三段文本与属性合并、定点替换和释放通过', report)
} finally { await browser.close() }
