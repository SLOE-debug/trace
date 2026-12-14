// Run against both a plain web root and the deployed subdirectory using TRACE_BASE.
import assert from 'node:assert/strict'
import { base, launch } from './browser.mjs'

const { page, browser, check } = await launch()
page.setDefaultTimeout(5500)
const bad = []
page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()) })
const code = page.locator('#code')
const frame = page.frameLocator('#surface iframe')
const status = page.locator('#status')
const when = state => page.waitForFunction(key => document.querySelector('#status')?.dataset.state === key, state)
const chosen = key => page.locator(`[data-example="${key}"]`)
const button = name => frame.getByRole('button', { name, exact: true })

async function template(name) {
  await chosen(name).click()
  await when('ok')
  const lines = (await code.inputValue()).split('\n').length
  assert.ok(lines >= 20 && lines <= 40)
  assert.equal(await chosen(name).getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#surface iframe').getAttribute('sandbox'), 'allow-scripts')
  assert.equal(await frame.locator('script[type="importmap"]').count(), 1)
}

async function examples() {
  await template('start')
  assert.equal(await frame.locator('strong').innerText(), '12小时')
  await button('增加工单').click()
  assert.equal(await frame.locator('strong').innerText(), '16小时')
  await button('撤销 (1)').click()
  assert.equal(await frame.locator('strong').innerText(), '12小时')

  await template('list')
  await frame.locator('.ticket').first().click()
  const current = frame.locator('.ticket.on')
  assert.match(await current.innerText(), /PB-001/)
  const item = await current.elementHandle()
  await button('倒序排列').click()
  assert.match(await frame.locator('.ticket').last().innerText(), /PB-001/)
  assert.ok(await current.evaluate((el, prior) => el === prior, item))

  await template('svg')
  const ring = frame.locator('svg circle').last()
  assert.equal(await ring.evaluate(el => el.namespaceURI), 'http://www.w3.org/2000/svg')
  await frame.locator('input').press('ArrowRight')
  assert.equal(await ring.getAttribute('stroke-dasharray'), '66 100')
  await button('触发局部错误').click()
  assert.match(await frame.locator('[role=alert]').innerText(), /暂时不可用/)
  await frame.locator('input').press('ArrowRight')
  await button('恢复预览').click()
  assert.equal(await ring.getAttribute('stroke-dasharray'), '67 100')

  await template('optimistic')
  await button('推进状态').click()
  assert.match(await frame.locator('h1').innerText(), /进行中/)
  await frame.locator('input').first().fill('周五回访客户')
  await frame.getByText(/状态已回滚/).waitFor()
  assert.match(await frame.locator('h1').innerText(), /待处理/)
  assert.equal(await frame.locator('input').first().inputValue(), '周五回访客户')
  await frame.locator('[type=checkbox]').uncheck()
  await button('推进状态').click()
  await frame.getByText('保存成功').waitFor()
  assert.match(await frame.locator('h1').innerText(), /进行中/)
  console.log('四个模板的交互、DOM 复用、SVG、恢复、乐观回滚与成功提交通过')
}

async function editing() {
  await template('start')
  const original = await code.inputValue()
  assert.ok(await code.evaluate(el => el.clientHeight > 240 && parseFloat(getComputedStyle(el).fontSize) >= 14))
  await code.focus()
  await code.press('Control+Home')
  await code.press('Tab')
  assert.equal(await code.inputValue(), '  ' + original)
  await code.press('Shift+Tab')
  assert.equal(await code.inputValue(), original)
  await code.evaluate(el => el.setSelectionRange(0, el.value.indexOf('count:')))
  await code.press('Tab')
  assert.ok((await code.inputValue()).startsWith('  import'))
  await code.press('Shift+Tab')
  assert.equal(await code.inputValue(), original)
  await code.press('Escape')
  await code.press('Tab')
  assert.ok(await code.evaluate(el => el !== document.activeElement))

  const revised = original.replace('count: 3', 'count: 8')
  const elapsed = await code.evaluate(async (el, value) => {
    const host = document.querySelector('#surface')
    let count = 0
    const observer = new MutationObserver(events => {
      count += events.filter(e => e.addedNodes.length).length
    })
    observer.observe(host, { childList: true })
    for (const text of [value + '!', value]) {
      el.value = text
      el.dispatchEvent(new Event('input', { bubbles: true }))
      if (text !== value) await new Promise(r => setTimeout(r, 100))
    }
    const before = performance.now()
    while (!count && performance.now() - before < 1600) await new Promise(r => setTimeout(r, 5))
    const ms = performance.now() - before
    await new Promise(r => setTimeout(r, 180))
    observer.disconnect()
    return { count, ms }
  }, revised)
  assert.ok(elapsed.ms >= 190 && elapsed.count === 1, JSON.stringify(elapsed))
  await when('ok')
  assert.equal(await frame.locator('strong').innerText(), '32小时')
  await template('list')
  await template('start')
  assert.equal(await code.inputValue(), revised)
  // Keep the system clipboard untouched during automated checks.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } }
  }))
  await page.locator('#copy').click()
  assert.equal(await page.evaluate(() => window.copied), revised)
  await page.locator('#reset').click()
  await when('ok')
  assert.equal(await code.inputValue(), original)
  console.log('Tab、反向缩进、草稿、复制内容、重置和 200 ms 合并输入通过', elapsed)
}

async function errors() {
  const alert = page.locator('#error')
  for (const [src, message] of [
    ['const x = ;', /SyntaxError/],
    ['throw Error("错误示例")', /错误示例/],
    ['setTimeout(() => { throw Error("延迟报错") }, 40)', /延迟报错/],
    ['Promise.reject(Error("异步报错"))', /异步报错/],
    ['import "not-a-package"', /not-a-package/]
  ]) {
    await code.fill(src)
    await when('error')
    assert.ok(await alert.isVisible())
    assert.match(await alert.innerText(), message)
  }
  await code.fill('document.body.textContent = "</script> 原样传递"')
  await code.press('Control+Enter')
  await when('ok')
  assert.ok(await alert.isHidden())
  assert.equal(await frame.locator('body').innerText(), '</script> 原样传递')
  await code.fill('setTimeout(() => { throw Error("旧预览") }, 450)')
  await code.press('Control+Enter')
  await when('ok')
  await page.locator('#reset').click()
  await when('ok')
  await page.waitForTimeout(520)
  assert.equal(await status.getAttribute('data-state'), 'ok')
  assert.ok(await alert.isHidden())
  console.log('语法、同步、异步、导入报错与重跑隔离通过')
}

try {
  await page.goto(base + 'play/')
  await when('ok')
  await examples()
  await editing()
  check()
  await errors()
  assert.deepEqual(bad, [])
} finally { await browser.close() }
