import { stats } from './stats.mjs'

export const cases = ['previous', 'trace', 'vue', 'previous3', 'trace3']
export const reference = 'c37a16994a28658e1b3a4a9b87c5fc8ddc4071b2'
export const original = '9cf1b8de89dfc03ab7132d52f4af787fbd8e98e49476316529de80f536f2ddd4'

export function coldStats({ timings, memory, rounds }) {
  const out = []
  for (const key of cases) {
    const rows = timings.filter(row => row.key === key)
    const heap = memory.filter(row => row.key === key)
    for (const op of ['mount1k', 'mount10k']) {
      const group = rows.filter(row => row.op === op)
      for (const data of [group, heap]) {
        if (data.length !== rounds || data.some((row, i) => row.round !== i)) throw Error('冷挂载分组不全')
      }
      const result = { key, op, ...stats(group, ['dom', 'present']) }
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
