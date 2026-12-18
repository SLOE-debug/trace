// Verify every published percentile from the downloadable measurements.
// This path uses only Node. Original DevTools files are checked separately in replay.mjs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { groups } from './workload.js'
import { markdown } from './markdown.mjs'
import { variants, rotate } from './order.mjs'
import { cases, coldStats, operations, original, reference, workload } from './cold-stats.mjs'
import { property } from './cold-views.mjs'
import { fourRuns } from './profile-runs.mjs'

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

const controls = JSON.parse(load('bench/duel/cold.json'))
assert.deepEqual(controls.map(c => c.scheduling), ['default', 'performance'])
assert.equal(report.coldSha, sha(load('bench/duel/cold.json')))
assert.equal(report.controls.length, controls.length)
for (const [i, { scheduling, rounds, reference, retries, summary, timings }] of controls.entries()) {
  const { summary: rows, ...header } = report.controls[i]
  assert.deepEqual(header, { scheduling, rounds, reference, retries: retries.length })
  assert.deepEqual(rows.map(({ series, ...row }) => row), summary)
  for (const { key, op, series } of rows) {
    const records = timings.filter(r => r.key === key && r.op === op)
    for (const metric of ['dom', 'present']) {
      assert.equal(series[metric].length, rounds)
      for (const r of records) assert.equal(series[metric][r.round], r[metric])
    }
  }
}
const originalView = load('tests/chromium/vue/trace-view.js')
for (const c of controls) {
  assert.equal(c.chrome, report.chrome)
  assert.deepEqual(c.versions, sizes.versions)
  assert.equal(c.original, original)
  assert.equal(c.reference, reference)
  assert.equal(c.trace, sha(load('trace.js')))
  assert.equal(c.view, sha(originalView))
  assert.equal(c.property, sha(property))
  assert.ok(c.rounds >= 20 && c.rounds % (cases.length * 2) === 0)
  assert.equal(c.timings.length, c.rounds * cases.length * (operations.length - 1))
  assert.equal(c.memory.length, c.rounds * cases.length)
  for (let i = 0; i < c.rounds; i++) {
    const order = Math.floor(i / cases.length) % 2 ? cases.toReversed() : cases
    for (const [j, op] of operations.entries()) {
      const group = op === 'heap' ? c.memory : c.timings.filter(r => r.action === op)
      assert.deepEqual(group.filter(r => r.round === i).map(r => r.key), rotate(order, i + j))
    }
  }
  for (const r of c.timings) {
    assert.equal(r.rows, r.op === 'mount10k' ? 10000 : 1000)
    assert.ok(Number.isFinite(r.gc) && r.gc >= 0 && r.gc <= r.dom)
    assert.equal(r.op, workload(r.key, r.action).op)
    assert.ok(r.present >= r.paintEnd && r.paintEnd >= r.dom)
  }
  for (const r of c.memory) {
    assert.ok([r.state, r.disposed].every(x => x.count === 0 && x.held === false))
    for (const stage of ['baseline', 'mounted', 'steady', 'changed', 'settled', 'idle'])
      assert.ok(r.peak >= r[stage].heap)
  }
  assert.deepEqual(coldStats(c), c.summary)
  const samples = [...c.timings, ...c.memory, ...c.retries]
  assert.equal(samples.length, Object.keys(c.hashes).length)
  for (const sample of samples) assert.match(c.hashes[sample.name], /^[a-f0-9]{64}$/)
}
console.log('两组冷挂载对照与源码校验通过')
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
assert.equal(report.fourProfiles.length, 6)
for (const run of fourRuns) for (const op of Object.keys(run.jobs)) for (const engine of run.engines) {
  const id = engine + '-' + op
  const { hot } = report.fourProfiles.find(row => row.op === op && row.engine === engine)
  assert.ok(evidence[id + '.cpuprofile'] && hashes['profile-' + id])
  assert.equal(checkTree(hot.tree), hot.n)
}
for (const [group, ops] of Object.entries(groups)) for (const op of ops) for (const engine of variants(group)) {
  const match = r => r.engine === engine && r.op === op
  const record = report.summary.find(match)
  const rows = timing.samples.filter(match)
  assert.equal(rows.length, timing.rounds)
  assert.ok(rows.every(r => hashes[r.name] && r.present >= r.paintEnd && r.paintEnd >= r.dom))
  assert.ok(evidence[engine + '-' + op + '.cpuprofile'])
  assert.equal(checkTree(record.hot.tree), record.hot.n)
  assert.ok(rows.every(r => r.gc >= 0 && r.gc <= r.dom))
  assert.equal(record.gcRounds, rows.filter(r => r.gc > 0).length)
  for (const key of ['dom', 'gc', 'present', 'style', 'layout', 'prepaint', 'paint', 'paintEnd'])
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
for (const { group, engine, rounds, baseline, name, detached } of cycles.runs) {
  const row = report.stress.find(r => r.engine === engine && r.group === group)
  assert.ok(hashes[name])
  assert.equal(row.watched, rounds.reduce((total, r) => total + r.watched, 0))
  assert.ok(rounds.every(r => r.held === 0))
  assert.equal(row.held, 0)
  assert.deepEqual(row.detached, detached)
  assert.equal(row.min, Math.min(...rounds.map(r => r.nodes - baseline.nodes)))
  assert.equal(row.max, Math.max(...rounds.map(r => r.nodes - baseline.nodes)))
  assert.equal(row.listeners, Math.max(...rounds.map(r => r.listeners - baseline.listeners)))
  assert.equal(row.first, rounds[0].nodes - baseline.nodes)
  assert.equal(row.last, rounds.at(-1).nodes - baseline.nodes)
}
assert.equal(markdown(report), load('bench/duel/RESULTS.md').toString(), '报告与逐轮汇总不符')
console.log('逐轮数据复算通过', { cells, timings: report.n, memory: matched, profiles: report.summary.length + report.fourProfiles.length })
