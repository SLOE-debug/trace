import { stats } from './stats.mjs'

// Rotate all eight variants through the same positions in both directions.
export const cases = ['trace', 'previous', 'vue', 'trace4', 'previous4', 'vue4', 'property', 'previousProperty']
export const operations = ['mount1k', 'mount10k', 'update', 'heap']
export const reference = '1b4cfc530f5594c84405489b79da988e94110ee3'
export const original = '6837a62cb5d83ff390a48c33440fd7558b97c4ae2a9861c9c43fb4fc2f3e3275'

export function workload(key, op) {
  const wide = key.endsWith('4')
  const large = op === 'mount10k' || op === 'heap'
  return {
    engine: key.startsWith('vue') ? 'vue' : 'trace',
    group: wide ? (large ? 'fourLarge' : 'four') : (large ? 'large' : 'list'),
    op: wide && op === 'update' ? 'update4' : op
  }
}

export function coldStats({ timings, memory, rounds }) {
  const out = []
  for (const key of cases) {
    const rows = timings.filter(row => row.key === key)
    const heap = memory.filter(row => row.key === key)
    for (const action of operations) {
      if (action === 'heap') continue
      const { op } = workload(key, action)
      const group = rows.filter(row => row.op === op)
      for (const data of [group, heap]) {
        if (data.length !== rounds || data.some((row, i) => row.round !== i)) throw Error('分组不全 · ' + key + ' ' + op)
      }
      const result = { key, op, ...stats(group, ['dom', 'present', 'gc']) }
      if (op === 'mount10k') {
        const metrics = heap.map(row => ({
          peak: row.peak, steady: row.steady.heap, idle: row.idle.heap
        }))
        Object.assign(result, stats(metrics, ['peak', 'steady', 'idle']))
        result.subscriptions = group[0].subscriptions
        if (group.some(row => row.subscriptions !== result.subscriptions)) throw Error('订阅数漂移')
      }
      out.push(result)
    }
  }
  return out
}
