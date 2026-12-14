// Offline check. Re-extract each sample from the compressed Chrome traces.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { timings, summary } from './timing.mjs'

const root = process.argv[2]
if (!root) throw Error('请提供解压后的 results 目录')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
let traces = 0, measured = 0
function trace(dir, name) {
  const bytes = readFileSync(resolve(dir, name + '.json.gz'))
  traces++
  return JSON.parse(gunzipSync(bytes)).traceEvents
}

function verify(record, name, values) {
  assert.equal(values.length, 25)
  assert.deepEqual(values, record.samples[name], name + ' 逐次读数不符')
  assert.deepEqual(summary(values), (record.summary ?? record.results)[name], name + ' 汇总不符')
  assert.equal(new Set(values.map(row => row.frame)).size, values.length, '重复使用了同一帧')
  measured += values.length
}

for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const dir = resolve(root, entry.name)
  const profile = resolve(dir, 'profile.json')
  const ab = resolve(dir, 'ab.json')
  if (existsSync(profile)) {
    const record = read(profile)
    for (const mode of ['full', 'virtual']) {
      const events = trace(dir, mode)
      for (const kind of ['field', 'direction']) for (const key of ['id', 'priority', 'hours']) {
        const label = kind + '-' + key
        verify(record, mode + '-' + label, timings(events, label))
      }
    }
    verify(record, 'bench-reverse', timings(trace(dir, 'bench-reverse'), 'trace-bench'))
  }
  if (existsSync(ab)) {
    const record = read(ab)
    for (const name of ['before-board', 'after-board', 'before-bench', 'after-bench']) {
      const rows = []
      for (let i = 0; i < 5; i++)
        rows.push(...timings(trace(dir, name + '-' + i), 'reverse'))
      verify(record, name, rows)
    }
  }
}
assert.ok(measured, '没有找到管线记录')
console.log(`${traces} 份轨迹、${measured} 次操作的帧编号、各阶段耗时及汇总均吻合`)
