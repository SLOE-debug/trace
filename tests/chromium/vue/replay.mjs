// Offline audit. No driver or comparison package is needed to re-read the evidence.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { variants, order, engines } from './order.mjs'
import { gcOverlap } from './gc.mjs'
import { flameTree } from './stacks.mjs'
import { groups } from './workload.js'
import { frameResults } from './stats.mjs'

const dir = resolve(process.env.OUT_DIR)
export const read = file => JSON.parse(readFileSync(resolve(dir, file)))
export const sha = data => createHash('sha256').update(data).digest('hex')
const rows = { list: 1000, large: 10000, fanout: 500, deep: 100, form: 12 }

function recordings(samples) {
  const files = new Map()
  for (const sample of samples) {
    if (!files.has(sample.name)) files.set(sample.name, [])
    files.get(sample.name).push(sample)
  }
  return files
}
function replay(name, hashes) {
  const buffer = readFileSync(resolve(dir, name + '.json.gz'))
  hashes[name] = sha(buffer)
  return JSON.parse(gunzipSync(buffer)).traceEvents
}

function checkTimings(run, hashes) {
  const { rounds, samples } = run
  assert.ok(rounds > 0 && rounds % 24 === 0, '必须覆盖全部轮换顺序')
  const count = Object.entries(groups).reduce((n, [key, ops]) => n + variants(key).length * ops.length, 0)
  assert.equal(samples.length, rounds * count)
  for (let i = 0; i < rounds; i++) {
    for (const [j, [group, ops]] of Object.entries(groups).entries()) {
      const all = samples.filter(s => s.group === group && i === s.round)
      assert.deepEqual([...new Set(all.map(s => s.engine))], order(i, j, group))
      for (const engine of variants(group)) {
        const session = all.filter(s => s.engine === engine)
        assert.deepEqual(session.map(s => s.op).sort(), ops.toSorted())
        assert.equal(new Set(session.map(s => s.name)).size, 1)
      }
    }
  }
  for (const [name, batch] of recordings(samples)) {
    const trace = replay(name, hashes)
    const timings = frameResults(trace, batch.map(s => s.op))
    for (const [index, recorded] of batch.entries()) {
      const { group, op } = recorded
      recorded.gc = gcOverlap(trace, op)
      assert.ok(recorded.gc >= 0 && recorded.gc <= recorded.dom)
      assert.equal(recorded.rows, ['clear', 'unmount'].includes(op) ? 0 : rows[group])
      assert.ok(recorded.before > 0 && recorded.after > 0 && recorded.afterFrame > 0)
      assert.equal(recorded.times.length, op === 'input' ? 24 : 0)
      for (const [key, value] of Object.entries(timings[index]))
        assert.equal(recorded[key], value, [name, op, key].join('/'))
    }
  }
}

function checkMemory(memory, hashes) {
  const { rounds, samples } = memory
  assert.ok(rounds > 0 && rounds % 24 === 0)
  assert.equal(samples.length, rounds * (4 * 4 + 5 * 3))
  const sessions = new Set(samples.map(s => [s.engine, s.round, s.group, s.op].join('-')))
  assert.equal(sessions.size, samples.length)
  const cases = ['list-clear', 'large-clear', 'list-unmount', 'large-unmount',
    'fanout-fanout', 'deep-deep', 'form-input', 'form-checkbox', 'form-options']
  for (let i = 0; i < rounds; i++) for (const [j, name] of cases.entries()) {
    const ids = samples.filter(s => s.round === i && s.group + '-' + s.op === name).map(s => s.engine)
    assert.deepEqual(ids, order(i, j, name.split('-')[0]))
  }
  for (const row of samples) {
    const trace = replay(row.name, hashes)
    const counters = trace.filter(e => e.name === 'UpdateCounters' && e.args.data.jsHeapSizeUsed)
    assert.equal(counters.length, row.counters)
    assert.ok(row.counters > 0)
    const phases = ['baseline', 'mounted', 'steady', 'changed', 'settled', 'idle']
    const peak = Math.max(...counters.map(e => e.args.data.jsHeapSizeUsed), ...phases.map(k => row[k].heap))
    assert.equal(peak, row.peak)
    assert.deepEqual(row.disposed, { count: 0, held: false })
    if (row.op === 'clear') assert.deepEqual(row.state, row.disposed)
    else assert.equal(row.state.count, rows[row.group])
  }
}

function checkCycles(cycles, hashes) {
  const runs = new Map(cycles.runs.map(r => [r.name, r]))
  assert.equal(runs.size, 13)
  for (const group of ['list', 'fanout', 'deep', 'form']) for (const engine of variants(group)) {
    const key = 'cycles-' + group + '-' + engine
    const run = runs.get(key)
    const trace = replay(key, hashes)
    const markers = new Set(trace.filter(e => e.name.startsWith('cycle-')).map(e => e.name))
    assert.equal(run.rounds.length, 24)
    for (const [index, row] of run.rounds.entries()) {
      for (const suffix of [':start', ':end']) assert.ok(markers.has('cycle-' + (index + 1) + suffix))
      assert.ok(row.watched >= rows[group])
      assert.equal(row.held, 0)
    }
  }
}

export function audit(timing, memory, sizes, hot, cycles) {
  for (const run of [memory, sizes, cycles]) assert.deepEqual(run.versions, timing.versions)
  assert.equal(memory.chrome, timing.chrome)
  for (const [file, expected] of Object.entries(sizes.workload)) {
    assert.equal(sha(readFileSync(new URL('../../../' + file, import.meta.url))), expected, file + ' 已变化')
  }
  for (const row of sizes.rows.filter(r => r.engine === 'trace')) {
    const source = readFileSync(new URL('../../../' + row.file, import.meta.url))
    assert.equal(sha(source), row.sha256, row.file + ' 已变化，请重新采集')
  }
  const hashes = {}, evidence = {}, trees = {}
  function artifact(file) {
    const buffer = readFileSync(resolve(dir, file))
    evidence[file] = sha(buffer)
    return JSON.parse(buffer)
  }
  checkTimings(timing, hashes)
  checkMemory(memory, hashes)
  assert.equal(cycles.chrome, timing.chrome)
  checkCycles(cycles, hashes)
  for (const [group, ops] of Object.entries(groups)) for (const op of ops) for (const engine of variants(group)) {
    const id = engine + '-' + op
    const profile = artifact(id + '.cpuprofile')
    const trace = replay('profile-' + id, hashes)
    assert.equal(profile.samples.length, profile.timeDeltas.length)
    assert.ok(profile.samples.length >= hot[id].total && hot[id].total > 0)
    trees[id] = flameTree(profile, trace, hot[id], group === 'large' ? 6 : group === 'form' ? 70 : 30)
  }
  for (const engine of engines) for (const phase of ['large', 'idle']) {
    const { snapshot, nodes, edges } = artifact(engine + '-' + phase + '.heapsnapshot')
    assert.equal(nodes.length, snapshot.meta.node_fields.length * snapshot.node_count)
    assert.equal(edges.length, snapshot.meta.edge_fields.length * snapshot.edge_count)
  }
  return { hashes, evidence, trees }
}
