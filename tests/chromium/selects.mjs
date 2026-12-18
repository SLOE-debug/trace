// Isolate bind() cost from the cost of constructing 500 selects and 4,000 options.
import assert from 'node:assert/strict'
import { base, launch, save, settle } from './browser.mjs'
import { percentile } from './timing.mjs'

const { browser, page, cdp, check } = await launch()
const rounds = Number(process.env.SELECT_ROUNDS || 16)
const samples = []
async function memory() {
  await cdp.send('HeapProfiler.collectGarbage')
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  const { jsEventListeners } = await cdp.send('Memory.getDOMCounters')
  return { usedSize, jsEventListeners }
}

async function measure(audit = false) {
  await page.goto(base + 'tests/')
  await page.evaluate(async audit => {
    // Only instrument a separate pass. Weak references cannot keep an observer alive.
    if (audit) {
      const Native = window.MutationObserver, refs = [], detached = new WeakSet()
      let disconnected = 0
      window.MutationObserver = class extends Native {
        constructor(fn) {
          super(fn)
          refs.push(new WeakRef(this))
        }
        disconnect() {
          if (!detached.has(this)) disconnected++
          detached.add(this)
          super.disconnect()
        }
      }
      window.observerCounts = () => ({
        created: refs.length, disconnected, held: refs.filter(r => r.deref()).length
      })
    }
    const { createTrace, subscriptions } = await import('../trace.js')
    const { bind } = await import('../plugins/bind.js')
    const state = createTrace().store({ value: '4' })
    const model = bind(state, 'value')
    const template = document.createElement('select')
    for (let j = 0; j < 8; j++) template.add(new Option('选项 ' + j, String(j)))
    const cells = Array.from({ length: 500 }, () => template.cloneNode(true))
    document.body.replaceChildren(...cells)
    let stops
    function checkValues(first, rest) {
      if (cells.some((el, i) => el.value !== (i % 2 ? rest : first))) throw Error('动态选项不同步')
    }
    window.grid = {
      bindAll() {
        const t = performance.now()
        stops = cells.map(el => model(el))
        const ms = performance.now() - t
        checkValues('4', '4')
        return { ms, subscriptions: subscriptions() }
      },
      async replace() {
        const t = performance.now()
        for (const el of cells) el.options[4].value = '8'
        await Promise.resolve()
        const ms = performance.now() - t
        checkValues('', '')
        // Dispose alternate rows with pending mutations. A detached row must stay inert.
        for (const el of cells) el.options[6].value = '4'
        stops.forEach((off, i) => { if (!(i % 2)) off() })
        await Promise.resolve()
        await Promise.resolve()
        checkValues('', '4')
        state.value = '2'
        await Promise.resolve()
        checkValues('', '2')
        return { ms, subscriptions: subscriptions() }
      },
      async close() {
        const t = performance.now()
        stops.forEach((off, i) => { if (i % 2) off() })
        stops = null
        await Promise.resolve()
        const ms = performance.now() - t
        for (const el of cells) el.options[4].value = '4'
        state.value = '4'
        await Promise.resolve()
        checkValues('', '2')
        return { ms, subscriptions: subscriptions() }
      }
    }
  }, audit)
  await settle(page)
  const baseline = await memory()
  const mounted = await page.evaluate(() => grid.bindAll())
  const steady = await memory()
  const changed = await page.evaluate(() => grid.replace())
  const disposed = await page.evaluate(() => grid.close())
  const idle = await memory()
  check()
  assert.deepEqual([mounted.subscriptions, changed.subscriptions, disposed.subscriptions], [500, 250, 0])
  assert.equal(steady.jsEventListeners - baseline.jsEventListeners, 500)
  assert.equal(idle.jsEventListeners, baseline.jsEventListeners)
  if (audit) {
    const observers = await page.evaluate(() => observerCounts())
    assert.deepEqual(observers, { created: 500, disconnected: 500, held: 0 })
    return observers
  }
  return { mounted, changed, disposed, baseline, steady, idle }
}
try {
  for (let i = 0; i < rounds; i++) samples.push(await measure())
  const observers = await measure(true)
  const median = f => percentile(samples.map(f))
  const summary = {
    rounds, bindMs: median(r => r.mounted.ms), editMs: median(r => r.changed.ms),
    stopMs: median(r => r.disposed.ms), retained: median(r => r.steady.usedSize - r.baseline.usedSize)
  }
  save('selects', { chrome: browser.version(), summary, observers, samples })
  console.log('500 个下拉框绑定、选项更新、交错释放与卸载检查通过', summary, observers)
} finally { await browser.close() }
