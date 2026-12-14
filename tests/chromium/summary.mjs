// Optional report export. Reads stored measurements only. Never needed to start the app.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { percentile, summary } from './timing.mjs'

const [date, root] = process.argv.slice(2)
if (!date || !root) throw Error('请传入采集日期和存放各轮结果的目录')
const directories = readdirSync(root, { withFileTypes: true })
  .filter(item => item.isDirectory()).map(item => resolve(root, item.name)).sort()

function read(name) {
  const files = directories.map(dir => resolve(dir, name + '.json')).filter(path => existsSync(path))
  if (!files.length) throw Error('缺少 ' + name + '.json')
  return files.map(path => JSON.parse(readFileSync(path, 'utf8')))
}

// Combine raw timings. Percentiles of per-session medians would hide the long frames.
function combine(runs) {
  if (!runs.length) throw Error('缺少同版本的对照轨迹')
  return Object.fromEntries(Object.keys(runs[0].samples).map(key => {
    const samples = runs.flatMap(run => run.samples[key])
    return [key, { ...summary(samples), frames: samples.map(s => s.present), paints: samples.map(s => s.paintEnd) }]
  }))
}

const batches = read('profile')
const pairs = read('ab')
const profiles = [...new Set(batches.map(run => run.version))].sort((a, b) => parseInt(b) - parseInt(a))
  .map(version => {
    const match = run => run.version === version
    const sessions = batches.filter(match)
    return { version, sessions: sessions.length, results: combine(sessions), paired: combine(pairs.filter(match)) }
  })

const median = values => +percentile(values).toFixed(4)
const controls = read('comparison')
const { versions, behavior } = controls[0]
for (const run of controls) {
  if (JSON.stringify(run.versions) !== JSON.stringify(versions) || run.version !== controls[0].version)
    throw Error('对照框架或浏览器版本不一致')
  if (JSON.stringify(run.behavior) !== JSON.stringify(behavior))
    throw Error('对照组的焦点或节点移动结果不一致')
}
const samples = controls.flatMap(run => run.samples)
const comparison = []
for (const mode of ['keyed', 'slot', 'window']) for (const engine of ['trace', 'solid1', 'solid2']) {
  const group = samples.filter(r => r.engine === engine && r.mode === mode)
  const result = { mode, engine, n: group.length, mount: median(group.map(r => r.mount)) }
  for (const { op } of group[0].rows)
    result[op] = median(group.map(r => r.rows.find(o => o.op === op).ms))
  comparison.push(result)
}

const selection = []
for (const size of [1000, 10000]) for (const engine of ['trace', 'solid1', 'solid2']) {
  const groups = controls.flatMap(run => run.selection[size][engine])
  selection.push({ size, engine, n: groups.length, us: median(groups.map(ms => ms * 1000)) })
}

const heap = read('memory').flatMap(run => run.samples)
const usage = ['full', 'virtual', 'idle'].map(stage => {
  const phases = heap.filter(sample => sample.stage === stage)
  const fields = ['mounts', 'subscriptions', 'bytes', 'domBytes', 'nodes', 'jsEventListeners', 'held']
  return { stage, n: phases.length,
    ...Object.fromEntries(fields.map(k => [k, median(phases.map(p => p[k]))])) }
})

console.log(JSON.stringify({ date, profiles, versions, comparison, behavior, selection, usage }, null, 2))
