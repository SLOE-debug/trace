import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { audit, read, sha } from './replay.mjs'
import { stats, summarize } from './stats.mjs'
import { markdown } from './markdown.mjs'
import { variants } from './order.mjs'
import { fourRuns } from './profile-runs.mjs'

const timing = read('timing.json'), memory = read('memory.json')
const sizes = read('sizes.json'), hot = read('hot.json')
const cycles = read('cycles.json')
const { hashes, evidence, trees } = audit(timing, memory, sizes, hot, cycles)
const out = resolve(process.env.REPORT_DIR || process.env.OUT_DIR)
mkdirSync(out, { recursive: true })

function heapSummary(samples) {
  const cases = []
  for (const { group, op } of samples) {
    if (cases.some(c => c.group === group && c.op === op)) continue
    for (const engine of variants(group)) {
      const bucket = samples.filter(s => s.group === group && s.op === op && s.engine === engine)
      const values = bucket.map(s => ({
        baseline: s.baseline.heap, peak: s.peak, steady: s.steady.heap,
        settled: s.settled.heap, idle: s.idle.heap,
        reclaimed: s.steady.heap - s.idle.heap, retained: s.idle.heap - s.baseline.heap,
        listeners: s.idle.listeners - s.baseline.listeners,
        nodes: s.idle.nodes - s.baseline.nodes
      }))
      if (bucket.length !== memory.rounds) throw Error('内存采集不完整')
      cases.push({ group, op, engine, ...stats(values, Object.keys(values[0])),
        listenerMax: Math.max(...values.map(v => v.listeners)) })
    }
  }
  return cases
}

const { at, chrome, versions, rounds, samples, rejected } = timing
const summary = summarize(samples)
for (const row of summary) {
  const batch = samples.filter(s => s.engine === row.engine && s.op === row.op)
  batch.sort((a, b) => a.round - b.round)
  const { gc, gc95 } = stats(batch, ['gc'])
  Object.assign(row, { gc, gc95, gcRounds: batch.filter(s => s.gc > 0).length })
  row.series = {
    dom: batch.map(r => r.dom),
    present: batch.map(r => r.present),
    delta: batch.map(r => r.after - r.before)
  }
  if (row.op === 'input') {
    const times = batch.flatMap(s => s.times.map(input => ({ input })))
    row.typing = stats(times, ['input'])
  }
  row.hot = profileFor(row.engine, row.op)
}
function profileFor(engine, op) {
  const id = engine + '-' + op, profile = hot[id]
  return { n: profile.total, top: profile.self.slice(0, 5), stack: profile.stacks[0], tree: trees[id] }
}
const fourProfiles = fourRuns.flatMap(run => Object.keys(run.jobs).flatMap(op =>
  run.engines.map(engine => ({ engine, op, hot: profileFor(engine, op) }))))
const stress = cycles.runs.map(({ engine, group, rounds, baseline, detached }) => {
  const nodes = rounds.map(row => row.nodes - baseline.nodes)
  return {
    engine, group, n: rounds.length, first: nodes[0], last: nodes.at(-1),
    min: Math.min(...nodes), max: Math.max(...nodes), detached,
    held: rounds.reduce((sum, row) => sum + row.held, 0),
    watched: rounds.reduce((sum, row) => sum + row.watched, 0),
    listeners: Math.max(...rounds.map(row => row.listeners - baseline.listeners))
  }
})
const cold = read('cold.json')
const controls = cold.map(({ scheduling, rounds, reference, retries, summary, timings }) => ({
  scheduling, rounds, reference, retries: retries.length,
  summary: summary.map(row => {
    const batch = timings.filter(r => r.key === row.key && r.op === row.op).sort((a, b) => a.round - b.round)
    const series = { dom: batch.map(r => r.dom), present: batch.map(r => r.present) }
    return { ...row, series }
  })
}))
const observations = JSON.stringify({ timing, memory, sizes, hashes, evidence, cycles })
const report = { at, chrome, stress, controls, fourProfiles, coldSha: sha(JSON.stringify(cold)), versions, rounds, n: samples.length, rejected, summary,
  memoryRounds: memory.rounds, memoryN: memory.samples.length, memory: heapSummary(memory.samples),
  sizes, sha256: sha(observations), traces: Object.keys(hashes).length }
writeFileSync(resolve(out, 'observations.json'), observations)
writeFileSync(resolve(out, 'cold.json'), JSON.stringify(cold))
writeFileSync(resolve(out, 'results.json'), JSON.stringify(report))
writeFileSync(resolve(out, 'RESULTS.md'), markdown(report))
console.log('复核通过', { samples: samples.length, traces: report.traces, memory: memory.samples.length, sha: report.sha256 })
