import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { launch, capture } from '../browser.mjs'
import { install, open } from './fixtures.mjs'
import { groups } from './workload.js'
import { engines, variants } from './order.mjs'

// Keep profiler overhead outside all timings. Restrict hot stacks to tagged update intervals.
function hotspots(profile, trace) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n]))
  const parents = new Map()
  for (const node of nodes.values()) for (const child of node.children || []) parents.set(child, node.id)
  const marks = trace.filter(e => e.name === 'hot:start' || e.name === 'hot:end').sort((a, b) => a.ts - b.ts)
  let time = profile.startTime, j = 0, total = 0
  const self = new Map(), stacks = new Map()
  // V8 may interleave native entry samples with negative deltas.
  const samples = profile.samples.map((id, i) => ({ id, time: time += profile.timeDeltas[i] }))
  for (const { id, time } of samples.sort((a, b) => a.time - b.time)) {
    while (marks[j]?.ts <= time) j++
    if (j % 2 === 0) continue
    total++
    const route = []
    for (let p = id; p; p = parents.get(p)) {
      const { callFrame: frame } = nodes.get(p)
      const name = (frame.functionName || '(anonymous)') + (frame.url ? ' ' + frame.url.split('/').at(-1) + ':' + (frame.lineNumber + 1) : '')
      route.unshift(name)
    }
    const leaf = route.at(-1), path = route.join(' → ')
    self.set(leaf, (self.get(leaf) || 0) + 1)
    stacks.set(path, (stacks.get(path) || 0) + 1)
  }
  if (!total || !marks.length || marks.length % 2) throw Error('采样与操作窗口没有对齐')
  const top = counter => [...counter].sort((a, b) => b[1] - a[1]).slice(0, 12)
  return { total, self: top(self), stacks: top(stacks) }
}

const out = resolve(process.env.OUT_DIR)
mkdirSync(out, { recursive: true })
const h = await launch(), { cdp, page } = h
const result = {}
try {
  await install(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 })
  for (const engine of (process.env.ENGINES?.split(',') ?? engines)) {
    for (const [group, ops] of Object.entries(groups)) {
      if (!variants(group).includes(engine)) continue
      await open(h, engine)
      for (const op of ops) {
        const name = engine + '-' + op
        const n = group === 'large' ? 6 : group === 'form' ? 70 : 30
        await cdp.send('Profiler.start')
        const trace = await capture(h, 'profile-' + name, async () => page.evaluate(async params => {
          for (let i = 0; i < params.n; i++) {
            await duel.prepare(params)
            performance.mark('hot:start')
            await duel.exercise(params.op)
            performance.mark('hot:end')
          }
          duel.dispose()
        }, { op, group, n }))
        const { profile } = await cdp.send('Profiler.stop')
        writeFileSync(resolve(out, name + '.cpuprofile'), JSON.stringify(profile))
        const hot = result[name] = hotspots(profile, trace)
        console.log(name, hot.total, hot.self.slice(0, 3))
      }
    }
  }
} finally {
  writeFileSync(resolve(out, 'hot.json'), JSON.stringify(result))
  await h.browser.close()
}
