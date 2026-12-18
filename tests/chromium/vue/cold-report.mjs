// Verify page-cold samples against each trace, including the heap counter high-water mark.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { frameResults } from './stats.mjs'
import { cases, coldStats, reference, original } from './cold-stats.mjs'
import { rotate } from './order.mjs'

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
  assert.equal(data.scheduling, mode)
  assert.ok(rounds >= 20 && rounds % 10 === 0)
  assert.equal(timings.length, rounds * cases.length * 2)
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
    for (const [i, op] of ['mount1k', 'mount10k', 'heap'].entries()) {
      const sample = op === 'heap' ? memory : timings.filter(row => row.op === op)
      assert.deepEqual(sample.filter(row => row.round === round).map(r => r.key), rotate(order, round + i))
    }
  }
  for (const row of timings) {
    const parsed = frameResults(trace(row.name), [row.op])[0]
    for (const [field, value] of Object.entries(parsed)) assert.equal(row[field], value, row.name)
    assert.equal(row.rows, row.op === 'mount1k' ? 1000 : 10000)
    if (row.key !== 'vue') assert.ok(row.subscriptions > 0)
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
assert.equal(captures[0].triple, captures[1].triple)
assert.equal(captures[0].chrome, captures[1].chrome)
assert.deepEqual(captures[0].versions, captures[1].versions)
writeFileSync(resolve(out, 'cold.json'), JSON.stringify(captures))
