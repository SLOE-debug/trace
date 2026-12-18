import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launch, settle, capture } from '../browser.mjs'
import { order, rotate } from './order.mjs'
import { install, open, versions } from './fixtures.mjs'

const out = resolve(process.env.OUT_DIR)
mkdirSync(out, { recursive: true })
const h = await launch()
const { cdp, page } = h
const rounds = Number(process.env.MEM_ROUNDS || 24)
const result = { chrome: h.browser.version(), versions, rounds, samples: [] }

async function read(gc = true) {
  if (gc) {
    await cdp.send('HeapProfiler.collectGarbage')
    await cdp.send('HeapProfiler.collectGarbage')
  }
  const { usedSize: heap, embedderHeapUsedSize: embedder } = await cdp.send('Runtime.getHeapUsage')
  const { nodes, jsEventListeners: listeners } = await cdp.send('Memory.getDOMCounters')
  return { heap, embedder, nodes, listeners }
}

async function record(round, group, engine, op) {
  await open(h, engine)
  const name = ['heap', round, group, op, engine].join('-')
  let phases
  const trace = await capture(h, name, async () => {
    phases = await lifecycle(group, op, engine)
  }, ['disabled-by-default-devtools.timeline', 'v8'])
  const counters = trace.filter(e => e.name === 'UpdateCounters' && e.args.data.jsHeapSizeUsed)
  if (!counters.length) throw Error('没有 DevTools 内存计数器')
  const peak = Math.max(...counters.map(e => e.args.data.jsHeapSizeUsed),
    ...Object.values(phases).map(p => p.heap ?? 0))
  result.samples.push({ round, group, engine, op, name, ...phases, counters: counters.length, peak })
}

async function lifecycle(group, op, engine) {
  const baseline = await read()
  await page.evaluate(p => duel.prepare(p), { group, op: 'mount' })
  await page.evaluate(() => duel.exercise('mount'))
  const mounted = await read(false)
  await settle(page)
  const steady = await read()
  await page.evaluate(() => duel.watch())
  if (op !== 'unmount') await page.evaluate(id => duel.exercise(id), op)
  const changed = await read(false)
  await settle(page)
  const settled = await read()
  const clear = op === 'clear'
  const state = await page.evaluate(() => duel.status())
  if (clear && (state.count || state.held)) throw Error('清空后旧行仍在内存中 · ' + engine)
  await page.evaluate(() => duel.dispose())
  await settle(page)
  const idle = await read()
  const disposed = await page.evaluate(() => duel.status())
  if (disposed.count || disposed.held) throw Error('卸载后 DOM 未释放 · ' + engine)
  h.check()
  return { baseline, mounted, steady, changed, settled, idle, state, disposed }
}

try {
  await install(page)
  const cases = [['list', 'clear'], ['large', 'clear'], ['list', 'unmount'], ['large', 'unmount'], ['fanout', 'fanout'], ['deep', 'deep'], ['form', 'input'], ['form', 'checkbox'], ['form', 'options']]
  for (let i = 0; i < rounds; i++) {
    for (const entry of rotate(cases, i)) {
      const [group, op] = entry
      for (const engine of order(i, cases.indexOf(entry), group)) await record(i, group, engine, op)
    }
    console.log('堆内存轮次', i + 1, result.samples.length)
    writeFileSync(resolve(out, 'memory.json'), JSON.stringify(result))
  }
} finally { await h.browser.close() }
