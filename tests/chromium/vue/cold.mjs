// A/B page-cold controls. Redirect only the local module, never rewrite the working tree.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { base, launch, capture, save } from '../browser.mjs'
import { install, open, versions } from './fixtures.mjs'
import { frameResults } from './stats.mjs'
import { rotate } from './order.mjs'
import { sampleMemory } from './memory-sample.mjs'
import { cases, coldStats, original, reference } from './cold-stats.mjs'

const root = new URL('../../../', import.meta.url)
const before = execFileSync('git', ['show', reference + ':trace.js'], { cwd: root, windowsHide: true })
const source = readFileSync(new URL('trace.js', root))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
if (sha(before) !== original) throw Error('旧版内核校验失败')
const view = readFileSync(new URL('trace-view.js', import.meta.url), 'utf8')
const triple = view.replace('<span .textContent=${() => r.title}></span>', '<span>${() => r.title}</span>')
  .replace('${r.owner}', '${() => r.owner}').replace('${r.hours}', '${() => r.hours}')
if (!['title', 'owner', 'hours'].every(k => triple.includes('<span>${() => r.' + k + '}</span>')))
  throw Error('三处动态文本未命中模板')

const rounds = Number(process.env.COLD_ROUNDS || 20)
const scheduling = process.env.COLD_SCHEDULING || 'default'
const timings = [], memory = [], retries = []
const h = await launch(), { page } = h
const report = {
  chrome: h.browser.version(), versions, rounds, scheduling, reference, original,
  trace: sha(source), view: sha(view), triple: sha(triple), timings, memory, retries
}

let current
async function sample(key, round, op) {
  const engine = key === 'vue' ? 'vue' : 'trace'
  const id = ['cold', key, round, op].join('-')
  current = key
  if (op === 'heap') {
    await open(h, engine)
    const result = await sampleMemory(h, id, 'large', 'clear', engine)
    memory.push({ round, key, name: id, ...result })
    return
  }
  const group = op === 'mount1k' ? 'list' : 'large'
  for (let i = 0; i < 3; i++) {
    await open(h, engine)
    const name = id + '-' + i
    let sample
    const events = await capture(h, name, async () => {
      sample = await page.evaluate(p => duel.sample(p), { op, group })
    })
    const subscriptions = key === 'vue' ? null : await page.evaluate(async () =>
      (await import('../trace.js')).subscriptions())
    await page.evaluate(() => duel.dispose())
    h.check()
    try {
      const frame = frameResults(events, [op])[0]
      timings.push({ round, key, name, ...frame, ...sample, subscriptions })
      return
    } catch (e) {
      if (i === 2) throw e
      retries.push({ name, message: e.message })
    }
  }
}

try {
  await install(page)
  await page.route(base + 'trace.js', route => route.fulfill({
    contentType: 'text/javascript', body: current.startsWith('previous') ? before : source
  }))
  await page.route(base + '__duel/trace-view.js', route => route.fulfill({
    contentType: 'text/javascript', body: current.endsWith('3') ? triple : view
  }))
  for (let round = 0; round < rounds; round++) {
    const order = Math.floor(round / cases.length) % 2 ? cases.toReversed() : cases
    const ops = ['mount1k', 'mount10k', 'heap']
    for (const op of rotate(ops, round)) {
      for (const key of rotate(order, round + ops.indexOf(op))) await sample(key, round, op)
    }
    save('cold', report)
    console.log('冷挂载轮次', round + 1, '用时样本', timings.length, '内存样本', memory.length)
  }
  report.summary = coldStats(report)
  save('cold', report)
  console.table(report.summary)
} finally { await h.browser.close() }
