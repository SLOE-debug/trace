import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launch, capture } from '../browser.mjs'
import { install, open, versions } from './fixtures.mjs'
import { order, rotate } from './order.mjs'
import { groups } from './workload.js'
import { frameResults, summarize } from './stats.mjs'

const out = resolve(process.env.OUT_DIR)
const rounds = Number(process.env.ROUNDS || 48)
const h = await launch()
const run = { at: new Date().toISOString(), chrome: h.browser.version(), versions, rounds, samples: [], rejected: [] }
const save = () => writeFileSync(resolve(out, 'timing.json'), JSON.stringify(run))
mkdirSync(out, { recursive: true })

async function measure(engine, group, round) {
  const [first, ...rest] = groups[group]
  const operations = first.startsWith('mount') ? [first, ...rotate(rest, round)] : rotate(groups[group], round)
  for (let attempt = 0; attempt < 4; attempt++) {
    await open(h, engine)
    const name = [round, group, engine, attempt].join('-')
    const data = {}
    const trace = await capture(h, name, async () => {
      for (const op of operations) data[op] = await h.page.evaluate(args => duel.sample(args), { group, op })
    })
    try {
      const rows = frameResults(trace, operations)
      for (const row of rows) run.samples.push({ name, round, group, engine, ...row, ...data[row.op] })
      return
    } catch (e) {
      run.rejected.push({ name, reason: e.message })
      save()
      if (attempt === 3) throw e
    }
  }
}

try {
  await install(h.page)
  console.log('Chrome', run.chrome, versions)
  for (let i = 0; i < rounds; i++) {
    for (const group of rotate(Object.keys(groups), i)) {
      for (const engine of order(i, Object.keys(groups).indexOf(group), group)) await measure(engine, group, i)
      save()
    }
    console.log('轮次', i + 1, '有效样本', run.samples.length, '缺帧重录组', run.rejected.length)
  }
  console.table(summarize(run.samples).map(({ op, engine, dom, dom95, present, present95 }) =>
    ({ op, engine, dom, dom95, present, present95 })))
} finally { save(); await h.browser.close() }
