// Verify page-cold samples against each trace, including the heap counter high-water mark.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { frameResults } from './stats.mjs'
import { cases, coldStats, operations, reference, original, workload } from './cold-stats.mjs'
import { rotate } from './order.mjs'
import { gcOverlap } from './gc.mjs'
import { property } from './cold-views.mjs'

const out = resolve(process.env.OUT_DIR)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const source = sha(readFileSync(new URL('../../../trace.js', import.meta.url)))
const view = sha(readFileSync(new URL('trace-view.js', import.meta.url)))
const modes = ['default', 'performance']
const captures = []

for (const mode of modes) {
  const read = file => readFileSync(resolve(out, mode, file))
  const data = JSON.parse(read('cold.json'))
  const { timings, memory, rounds, summary } = data
  assert.equal(data.reference, reference)
  assert.equal(data.original, original)
  assert.equal(data.trace, source)
  assert.equal(data.view, view)
  assert.equal(data.property, sha(property))
  assert.equal(data.scheduling, mode)
  assert.ok(rounds >= 20 && rounds % (cases.length * 2) === 0)
  assert.equal(timings.length, rounds * cases.length * (operations.length - 1))
  assert.equal(memory.length, rounds * cases.length)
  assert.deepEqual(coldStats(data), summary)
  const hashes = {}
  function trace(name) {
    assert.match(name, /^cold-[a-zA-Z0-9-]+$/)
    assert.ok(!hashes[name])
    const bytes = read(name + '.json.gz')
    hashes[name] = sha(bytes)
    return JSON.parse(gunzipSync(bytes)).traceEvents
  }
  for (let round = 0; round < rounds; round++) {
    const order = Math.floor(round / cases.length) % 2 ? cases.toReversed() : cases
    for (const [i, op] of operations.entries()) {
      const sample = op === 'heap' ? memory : timings.filter(row => row.action === op)
      assert.deepEqual(sample.filter(row => row.round === round).map(r => r.key), rotate(order, round + i))
    }
  }
  for (const row of timings) {
    const events = trace(row.name)
    const parsed = frameResults(events, [row.op])[0]
    assert.equal(row.gc, gcOverlap(events, row.op))
    assert.ok(row.gc >= 0 && row.gc <= row.dom)
    for (const [field, value] of Object.entries(parsed)) assert.equal(row[field], value, row.name)
    assert.equal(row.rows, row.op === 'mount10k' ? 10000 : 1000)
    const expected = workload(row.key, row.action)
    assert.equal(row.op, expected.op)
    if (expected.engine === 'trace') assert.ok(row.subscriptions > 0)
    else assert.equal(row.subscriptions, null)
  }
  for (const row of memory) {
    const counters = trace(row.name).filter(e => e.name === 'UpdateCounters' && e.args.data.jsHeapSizeUsed)
    const { baseline, mounted, steady, changed, settled, idle, disposed, state } = row
    assert.equal(counters.length, row.counters)
    assert.ok(counters.length && !state.count && !state.held && !disposed.held && !disposed.count)
    assert.equal(row.peak, Math.max(...counters.map(e => e.args.data.jsHeapSizeUsed),
      ...[baseline, mounted, steady, changed, settled, idle].map(p => p.heap)))
  }
  for (const retry of data.retries) trace(retry.name)
  console.log(mode, Object.keys(hashes).length, '份冷挂载记录复算通过')
  captures.push({ ...data, hashes })
}
assert.equal(captures[0].chrome, captures[1].chrome)
assert.deepEqual(captures[0].versions, captures[1].versions)
writeFileSync(resolve(out, 'cold.json'), JSON.stringify(captures))
