// Verify every published percentile from the downloadable measurements.
// This path uses only Node. Original DevTools files are checked separately in replay.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { groups } from './workload.js'
import { variants } from './order.mjs'

const load = file => readFileSync(new URL('../../../' + file, import.meta.url))
const sha = value => createHash('sha256').update(value).digest('hex')
const raw = load('bench/duel/observations.json')
const { sizes, timing, memory, hashes, evidence, cycles } = JSON.parse(raw)
const report = JSON.parse(load('bench/duel/results.json'))
assert.equal(sha(raw), report.sha256)
assert.deepEqual(sizes, report.sizes)
assert.deepEqual(timing.versions, sizes.versions)
assert.equal(report.traces, Object.keys(hashes).length)
assert.equal(report.n, timing.samples.length)
assert.equal(report.memoryN, memory.samples.length)
assert.equal(report.rounds, timing.rounds)
assert.equal(report.memoryRounds, memory.rounds)
for (const [file, value] of Object.entries(sizes.workload)) assert.equal(sha(load(file)), value, file)
for (const { file, sha256 } of sizes.rows.filter(r => r.engine === 'trace'))
  assert.equal(sha(load(file)), sha256, file)

let matched = 0, cells = 0
function compare(record, key, values) {
  assert.equal(record.n, values.length)
  const sorted = values.toSorted((a, b) => a - b)
  for (const [q, suffix] of [[0.5, ''], [0.95, '95']]) {
    assert.equal(record[key + suffix], sorted[Math.ceil(q * values.length) - 1], key + suffix)
    cells++
  }
}
function checkTree([name, n, children]) {
  assert.ok(name && Number.isInteger(n) && n > 0)
  const sub = children.reduce((sum, item) => sum + checkTree(item), 0)
  assert.ok(sub <= n, name)
  return n
}
for (const [group, ops] of Object.entries(groups)) for (const op of ops) for (const engine of variants(group)) {
  const match = r => r.engine === engine && r.op === op
  const record = report.summary.find(match)
  const rows = timing.samples.filter(match)
  assert.equal(rows.length, timing.rounds)
  assert.ok(rows.every(r => hashes[r.name] && r.present >= r.paintEnd && r.paintEnd >= r.dom))
  assert.ok(evidence[engine + '-' + op + '.cpuprofile'])
  assert.equal(checkTree(record.hot.tree), record.hot.n)
  for (const key of ['dom', 'present', 'style', 'layout', 'prepaint', 'paint', 'paintEnd'])
    compare(record, key, rows.map(r => r[key]))
  compare(record, 'delta', rows.map(r => r.after - r.before))
  assert.deepEqual(record.series.dom, rows.map(r => r.dom))
  assert.deepEqual(record.series.present, rows.map(r => r.present))
  assert.deepEqual(record.series.delta, rows.map(r => r.after - r.before))
  if (op === 'input') compare(record.typing, 'input', rows.flatMap(r => r.times))
  matched += rows.length
}
assert.equal(matched, report.n)

matched = 0
for (const record of report.memory) {
  const rows = memory.samples.filter(r => r.group === record.group && r.op === record.op && r.engine === record.engine)
  assert.equal(rows.length, memory.rounds)
  assert.ok(rows.every(r => hashes[r.name] && !r.disposed.count && r.disposed.held === false))
  for (const key of ['baseline', 'steady', 'settled', 'idle']) compare(record, key, rows.map(r => r[key].heap))
  for (const key of ['nodes', 'listeners']) compare(record, key, rows.map(r => r.idle[key] - r.baseline[key]))
  compare(record, 'peak', rows.map(r => r.peak))
  compare(record, 'retained', rows.map(r => r.idle.heap - r.baseline.heap))
  compare(record, 'reclaimed', rows.map(r => r.steady.heap - r.idle.heap))
  assert.equal(record.listenerMax, Math.max(...rows.map(r => r.idle.listeners - r.baseline.listeners)))
  matched += rows.length
}
assert.equal(matched, report.memoryN)
assert.equal(cycles.runs.length, report.stress.length)
for (const { group, engine, rounds, baseline, name } of cycles.runs) {
  const row = report.stress.find(r => r.engine === engine && r.group === group)
  assert.ok(hashes[name])
  assert.equal(row.watched, rounds.reduce((total, r) => total + r.watched, 0))
  assert.ok(rounds.every(r => r.held === 0))
  assert.equal(row.held, 0)
  assert.equal(row.first, rounds[0].nodes - baseline.nodes)
  assert.equal(row.last, rounds.at(-1).nodes - baseline.nodes)
}
console.log('逐轮数据复算通过', { cells, timings: report.n, memory: matched, profiles: report.summary.length })
