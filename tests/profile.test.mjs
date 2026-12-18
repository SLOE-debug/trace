import assert from 'node:assert/strict'
import test from 'node:test'
import { gcOverlap } from './chromium/vue/gc.mjs'

const mark = (name, ts, dur, tid = 1, pid = 2) => ({ name, ts, dur, tid, pid })
const begin = mark('mount:start', 1000), end = mark('mount:dom', 6000)

test('回收耗时只计入本轮渲染主线程，裁剪边界并合并嵌套、重合的事件', () => {
  const trace = [begin, mark('MinorGC', 5200, 6000), mark('MajorGC', 500, 1800),
    mark('MinorGC', 1200, 600), mark('MajorGC', 2200, 400), mark('MinorGC', 3000, 300),
    mark('MajorGC', 0, 8000, 2), mark('MinorGC', 0, 8000, 1, 3), mark('V8.GC_SCAVENGER', 1000, 5000), end]
  assert.equal(gcOverlap(trace, 'mount'), 2.7)
})

test('没有回收时保留零读数，缺少标记时拒绝推测', () => {
  assert.equal(gcOverlap([begin, end], 'mount'), 0)
  assert.equal(gcOverlap([begin, end, mark('MinorGC', 6001, 300)], 'mount'), 0)
  assert.throws(() => gcOverlap([begin], 'mount'))
  assert.throws(() => gcOverlap([end], 'mount'))
})
