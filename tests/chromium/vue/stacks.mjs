import assert from 'node:assert/strict'

// Independently re-select the raw V8 samples by timestamp. Only function names,
// module basenames and source positions are exposed. No local paths or heap contents.
export function flameTree(profile, events, hot, repetitions) {
  const marks = tag => events.filter(e => e.name === tag).map(e => e.ts).sort((a, b) => a - b)
  const starts = marks('hot:start'), ends = marks('hot:end')
  assert.equal(starts.length, repetitions)
  assert.equal(ends.length, repetitions)
  ends.forEach((t, i) => assert.ok(t >= starts[i] && t <= (starts[i + 1] ?? Infinity)))
  const counts = new Map()
  let time = profile.startTime
  for (const [i, id] of profile.samples.entries()) {
    time += profile.timeDeltas[i]
    // Sample timestamps need not increase monotonically.
    let lo = 0, hi = starts.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (starts[mid] <= time) lo = mid + 1
      else hi = mid
    }
    if (lo && time < ends[lo - 1]) counts.set(id, (counts.get(id) || 0) + 1)
  }

  const nodes = new Map(profile.nodes.map(n => [n.id, n]))
  const self = new Map(), paths = new Map()
  function visit(id, parents) {
    const { callFrame: frame, children = [] } = nodes.get(id)
    const file = frame.url.split('/').at(-1)
    const name = (frame.functionName || '(anonymous)') + (frame.url ? ' ' + file + ':' + (frame.lineNumber + 1) : '')
    const path = [...parents, name]
    const n = counts.get(id) || 0
    if (n) {
      self.set(name, (self.get(name) || 0) + n)
      const key = path.join(' → ')
      paths.set(key, (paths.get(key) || 0) + n)
    }
    const kids = children.map(k => visit(k, path)).filter(k => k[1]).sort((a, b) => b[1] - a[1])
    const label = frame.url && frame.columnNumber >= 0 ? name + ':' + (frame.columnNumber + 1) : name
    return [label, kids.reduce((sum, node) => sum + node[1], n), kids]
  }
  const root = visit(profile.nodes[0].id, [])
  assert.equal(root[1], hot.total)
  for (const [name, n] of hot.self) assert.equal(self.get(name), n)
  for (const [key, n] of hot.stacks) assert.equal(paths.get(key), n)
  return root
}
