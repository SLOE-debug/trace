import { timings, percentile } from '../timing.mjs'
import { groups } from './workload.js'
import { engines } from './order.mjs'

export function frameResults(trace, operations) {
  const result = []
  for (const op of operations) {
    const row = timings(trace, op)[0]
    if (row.raf < row.paintEnd || row.dom > row.paintEnd || result.some(r => r.frame === row.frame))
      throw Error('未找到独立的更新帧 ' + op)
    result.push({ op, ...row })
  }
  return result
}

export function stats(rows, fields) {
  const result = { n: rows.length }
  for (const key of fields) {
    const values = rows.map(r => r[key])
    result[key] = percentile(values)
    result[key + '95'] = percentile(values, .95)
  }
  return result
}

export function summarize(samples) {
  const summary = []
  for (const op of Object.values(groups).flat()) for (const engine of engines) {
    const cases = samples.filter(s => s.engine === engine && s.op === op)
    if (!cases.length) continue
    const rows = cases.map(r => ({ ...r, delta: r.after - r.before }))
    summary.push({ op, engine, ...stats(rows, ['dom', 'style', 'layout', 'prepaint', 'paint', 'paintEnd', 'present', 'delta']) })
  }
  return summary
}
