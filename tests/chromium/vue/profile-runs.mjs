import { groups } from './workload.js'
import { variants } from './order.mjs'

// Profiling has its own browser pass. Do not mix its extra four-column cases
// or sampling overhead into the 15 timed workloads.
export const fourRuns = [
  { group: 'four', engines: ['trace', 'vue'], n: 30, jobs: { four1k: 'mount1k', update4: 'update4' } },
  { group: 'fourLarge', engines: ['trace', 'vue'], n: 6, jobs: { four10k: 'mount10k' } }
]

export const profileRuns = Object.entries(groups).map(([group, ops]) => ({
  group, engines: variants(group), n: group === 'large' ? 6 : group === 'form' ? 70 : 30,
  jobs: Object.fromEntries(ops.map(op => [op, op]))
})).concat(fourRuns)
