import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launch } from '../browser.mjs'
import { sampleMemory } from './memory-sample.mjs'
import { order, rotate } from './order.mjs'
import { install, open, versions } from './fixtures.mjs'

const out = resolve(process.env.OUT_DIR)
mkdirSync(out, { recursive: true })
const h = await launch()
const { page } = h
const rounds = Number(process.env.MEM_ROUNDS || 24)
const result = { chrome: h.browser.version(), versions, rounds, samples: [] }

async function record(round, group, engine, op) {
  await open(h, engine)
  const name = ['heap', round, group, op, engine].join('-')
  const sample = await sampleMemory(h, name, group, op, engine)
  result.samples.push({ round, group, engine, op, name, ...sample })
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
