// A separate run keeps one document for 24 rebuilds to distinguish cached templates
// from rows retained by subscribers. WeakRef and forced collections never enter timings.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { capture, launch, settle } from '../browser.mjs'
import { install, open, versions } from './fixtures.mjs'
import { variants } from './order.mjs'

const h = await launch(), { page, cdp } = h
const commands = {
  list: ['update', 'swap', 'pairs', 'sort'],
  fanout: ['fanout'],
  deep: ['deep'],
  form: ['input', 'checkbox', 'options']
}
const record = { chrome: h.browser.version(), versions, runs: [] }
const out = resolve(process.env.OUT_DIR)

async function collect() {
  for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize: heap } = await cdp.send('Runtime.getHeapUsage')
  const { nodes, jsEventListeners: listeners } = await cdp.send('Memory.getDOMCounters')
  return { nodes, listeners, heap }
}

async function cycle(group, index) {
  const watched = await page.evaluate(async ({ group, ops, index }) => {
    performance.mark('cycle-' + index + ':start')
    await duel.prepare({ group, op: 'mount' })
    await duel.exercise('mount')
    const seen = new Set(document.querySelectorAll('main *'))
    for (const op of ops) await duel.exercise(op)
    for (const node of document.querySelectorAll('main *')) seen.add(node)
    window.rowRefs = Array.from(seen, node => new WeakRef(node))
    return window.rowRefs.length
  }, { group, ops: commands[group], index })
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    duel.dispose()
  })
  const counters = await collect()
  const held = await page.evaluate(i => {
    const held = window.rowRefs.filter(ref => ref.deref()).length
    window.rowRefs = null
    performance.mark('cycle-' + i + ':end')
    return held
  }, index)
  assert.equal(held, 0, group + ' 有未释放的应用元素')
  return { ...counters, watched, held }
}

async function check(group, engine) {
  await open(h, engine)
  await settle(page)
  const name = 'cycles-' + group + '-' + engine
  const baseline = await collect(), rounds = []
  await capture(h, name, async () => {
    for (let index = 1; index <= 24; index++) rounds.push(await cycle(group, index))
  }, ['disabled-by-default-devtools.timeline', 'v8'])
  // Inspect only after the last memory counter reading. The inspector can itself retain nodes.
  await cdp.send('DOM.enable')
  const { detachedNodes } = await cdp.send('DOM.getDetachedDomNodes')
  await cdp.send('DOM.disable')
  const detached = detachedNodes.map(({ treeNode, retainedNodeIds }) => ({
    type: treeNode.nodeName, retained: retainedNodeIds.length
  }))
  const result = { name, group, engine, rounds, baseline, detached, idle: await collect() }
  record.runs.push(result)
  console.log(name, '节点增量', ...[0, 23].map(k => rounds[k].nodes - baseline.nodes),
    '监听增量', result.idle.listeners - baseline.listeners, '分离树', detached)
  writeFileSync(resolve(out, 'cycles.json'), JSON.stringify(record))
}

try {
  await install(page)
  for (const group of Object.keys(commands))
    for (const engine of variants(group)) await check(group, engine)
} finally { await h.browser.close() }
