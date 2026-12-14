import assert from 'node:assert/strict'
import { base, launch } from './browser.mjs'

const { browser, page, check } = await launch()
const context = page.context()
const get = selector => page.locator(selector)
const text = selector => get(selector).textContent()
const click = selector => get(selector).click()
const status = () => Promise.all([text('#local-status'), text('#remote-status')])
const otherErrors = []

async function receipt(fragment) {
  await page.waitForFunction(s => document.querySelector('#receipt').innerText.includes(s),
    fragment, { timeout: 5000 })
}
async function optimistic() {
  await click('#advance')
  assert.deepEqual(await status(), ['进行中', '待处理'])
  await receipt('保存成功')
  assert.deepEqual(await status(), ['进行中', '进行中'])
  await click('#offline')
  await click('#advance')
  await get('#local-note').fill('断网期间仍在编辑')
  assert.deepEqual(await status(), ['已完成', '进行中'])
  await receipt('回滚')
  assert.deepEqual(await status(), ['进行中', '进行中'])
  assert.equal(await get('#local-note').inputValue(), '断网期间仍在编辑')
  await click('#offline')
  await context.setOffline(true)
  try {
    await page.waitForFunction(() => !navigator.onLine)
    await click('#advance')
    await receipt('回滚')
    assert.deepEqual(await status(), ['进行中', '进行中'])
  } finally { await context.setOffline(false) }
  await page.waitForFunction(() => navigator.onLine)
  await click('#race')
  assert.deepEqual(await status(), ['待处理', '进行中'])
  await receipt('最新提交已确认')
  assert.deepEqual(await status(), ['待处理', '待处理'])
  await receipt('较早的回复已忽略')
  assert.deepEqual(await status(), ['待处理', '待处理'])
  console.log('即时保存、模拟断网、浏览器离线和乱序回复通过')
}

async function editors() {
  await click('#first .add')
  await click('#second .add')
  await click('#first .add')
  await click('#first .undo')
  assert.equal(await text('#first .total span'), '1 / 10 项')
  assert.equal(await text('#second .total span'), '1 / 10 项')
  assert.equal(await get('#first circle').last().getAttribute('stroke-dasharray'), '10 100')
  assert.ok(await get('#second .redo').isDisabled())
  await click('#break')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'recover')
  await click('#first .redo')
  assert.equal(await text('#first .total span'), '2 / 10 项')
  await click('#recover')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'break')
  assert.equal(await text('#first .total span'), '2 / 10 项')
  console.log('双编辑器、SVG 进度、错误隔离和恢复焦点通过')
}

async function note(target, value) {
  await target.waitForFunction(text => {
    const el = document.querySelector('#shared-note')
    return !el?.disabled && el?.value === text
  }, value, { timeout: 5000 })
}

async function tabs() {
  for (const kind of ['local', 'indexed']) {
    await click('#' + kind)
    await note(page, '')
    await get('#shared-note').fill(kind + ' 初稿')
    const opened = context.waitForEvent('page')
    await click('#other-tab')
    const tab = await opened
    tab.on('pageerror', e => otherErrors.push(e.message))
    await note(tab, kind + ' 初稿')
    await tab.locator('#shared-note').fill(kind + ' 二稿')
    await note(page, kind + ' 二稿')
    await tab.close()
  }
  assert.equal(new URL(page.url()).searchParams.get('storage'), 'indexed')
  await page.goBack()
  await note(page, 'local 二稿')
  await page.goForward()
  await note(page, 'indexed 二稿')
  await click('#erase')
  await note(page, '')
  for (let i = 0; i < 10; i++) {
    await click('#local')
    await note(page, 'local 二稿')
    await click('#indexed')
    await note(page, '')
  }
  console.log('新标签页、双向编辑、历史导航与 20 次存储切换通过')
}

async function dispose() {
  await click('#advance')
  const result = await page.evaluate(async () => {
    const { unmount } = await import('./page.js')
    const { getStores, subscriptions } = await import('../trace.js')
    unmount()
    await new Promise(requestAnimationFrame)
    return [subscriptions(), Object.keys(getStores()), document.querySelector('#examples').childNodes.length]
  })
  assert.deepEqual(result, [0, [], 0])
  assert.deepEqual(otherErrors, [])
  console.log('请求中卸载，订阅、状态和 DOM 均已清空')
}

try {
  page.setDefaultTimeout(6000)
  await page.goto(base + 'lab/')
  await optimistic()
  await editors()
  await tabs()
  await dispose()
  check()
} finally { await browser.close() }
