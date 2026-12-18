import assert from 'node:assert/strict'
import { base, launch, save, settle } from './browser.mjs'

const { page, cdp, browser, check } = await launch()

async function sample(stage) {
  for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage')
  const heap = await cdp.send('Runtime.getHeapUsage')
  const dom = await cdp.send('Memory.getDOMCounters')
  const app = await page.evaluate(() => window.probe.read())
  return { stage, bytes: heap.usedSize, domBytes: heap.embedderHeapUsedSize, ...dom, ...app }
}

try {
  await page.goto(base)
  await settle(page)
  await page.evaluate(async () => {
    const { unmount } = await import('./main.js')
    unmount()
    const { start } = await import('./app/workbench.js')
    const { rowWindow } = await import('./plugins/row-window.js')
    const { inspect } = await import('./trace-inspector.js')
    const { subscriptions, history, getStores } = await import('./trace.js')
    const host = document.querySelector('#app'), drawer = document.querySelector('#trace')
    const refs = []
    let release
    window.probe = {
      read() {
        return {
          subscriptions: subscriptions(), mounts: host.querySelectorAll('tbody tr').length,
          held: refs.filter(r => r.deref()).length, observed: refs.length
        }
      },
      start(virtual) {
        release = start(host, ms => inspect(drawer, ms),
          rowWindow({ virtual, overscan: virtual ? 5 : 2 }))
        for (const selector of ['tbody tr', 'tbody button', '.table-wrap'])
          refs.push(new WeakRef(host.querySelector(selector)))
      },
      async exercise() {
        const frame = () => new Promise(requestAnimationFrame)
        const port = host.querySelector('.table-wrap')
        for (let i = 0; i < 4; i++) {
          host.querySelector('tbody tr[aria-rowindex] .state').click()
          await Promise.resolve()
          host.querySelector('#undo').click()
          await Promise.resolve()
          host.querySelector('#direction').click()
          await frame()
          port.scrollTop = port.scrollHeight
          await frame()
          await frame()
          host.querySelector('#urgent-only').click()
          await frame()
          host.querySelector('#urgent-only').click()
          await frame()
        }
        release()
        release = null
        if (history.undoCount || history.redoCount || subscriptions() || Object.keys(getStores()).length)
          throw Error('卸载后历史、订阅或状态仍有残留')
      }
    }
  })
  const baseline = await sample('start')
  const samples = [baseline]
  for (let i = 0; i < 24; i++) {
    const virtual = i % 2 === 1
    await page.evaluate(mode => probe.start(mode), virtual)
    await settle(page)
    const mounted = await sample(virtual ? 'virtual' : 'full')
    assert.ok(virtual ? mounted.mounts > 0 && mounted.mounts < 1000 : mounted.mounts === 1000)
    assert.equal(mounted.held, 3)
    samples.push(mounted)
    await page.evaluate(() => probe.exercise())
    await settle(page)
    check()
    const idle = await sample('idle')
    samples.push(idle)
    assert.equal(idle.observed, (i + 1) * 3)
    assert.equal(idle.held, 0)
    assert.equal(idle.mounts, 0)
    assert.equal(idle.jsEventListeners, baseline.jsEventListeners)
    assert.equal(idle.subscriptions, 0)
  }
  console.table(samples)
  save('memory', { version: browser.version(), samples })
} finally {
  await browser.close()
}
