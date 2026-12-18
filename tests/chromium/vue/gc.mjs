// Count only the union of GC intervals inside the marked DOM-write window.
// Nested V8 subphases, concurrent workers and collections after the end mark are excluded.
export function gcOverlap(trace, op) {
  const start = trace.find(e => e.name === op + ':start')
  if (!start) throw Error('找不到操作起点 ' + op)
  const local = e => e.pid === start.pid && e.tid === start.tid
  const end = trace.find(e => local(e) && e.name === op + ':dom' && e.ts >= start.ts)
  if (!end) throw Error('找不到 DOM 写完的标记 ' + op)
  const events = trace.filter(e => local(e) && e.dur && (e.name === 'MinorGC' || e.name === 'MajorGC'))
  let last = start.ts, total = 0
  for (const e of events.sort((a, b) => a.ts - b.ts)) {
    const first = Math.max(last, e.ts)
    const finish = Math.min(end.ts, e.ts + e.dur)
    if (finish > first) {
      total += finish - first
      last = finish
    }
  }
  return +(total / 1000).toFixed(3)
}
