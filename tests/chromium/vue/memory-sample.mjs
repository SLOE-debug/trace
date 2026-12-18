// Identical lifecycle for both the full comparison and the cold-mount controls.
import { settle, capture } from '../browser.mjs'

export async function sampleMemory(h, name, group, op, engine) {
  const { cdp, page } = h
  async function read(gc = true) {
    if (gc) {
      await cdp.send('HeapProfiler.collectGarbage')
      await cdp.send('HeapProfiler.collectGarbage')
    }
    const { usedSize: heap, embedderHeapUsedSize: embedder } = await cdp.send('Runtime.getHeapUsage')
    const { nodes, jsEventListeners: listeners } = await cdp.send('Memory.getDOMCounters')
    return { heap, embedder, nodes, listeners }
  }

  async function lifecycle() {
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

  let phases
  const trace = await capture(h, name, async () => {
    phases = await lifecycle()
  }, ['disabled-by-default-devtools.timeline', 'v8'])
  const counters = trace.filter(e => e.name === 'UpdateCounters' && e.args.data.jsHeapSizeUsed)
  if (!counters.length) throw Error('没有 DevTools 内存计数器')
  const peak = Math.max(...counters.map(e => e.args.data.jsHeapSizeUsed),
    ...Object.values(phases).map(p => p.heap ?? 0))
  return { ...phases, counters: counters.length, peak }
}
