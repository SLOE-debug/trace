import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrace, effect, getStores, history, onTrace, subscriptions } from '../trace.js'

test('同名状态可存在于多个编辑器，记录、撤销和重做相互独立', async () => {
  const left = createTrace('左'), right = createTrace('右')
  const records = [], counts = []
  const off = onTrace(record => records.push([record.origin, record.type, record.patches[0]?.path]))
  const a = left.store({ text: 'A' }, 'editor')
  const b = right.store({ text: 'B' }, 'editor')
  const stop = effect(() => { counts.push([left.history.undoCount, left.history.redoCount]) })
  left.tx('写入左侧', () => a.text = 'A+')
  right.tx('写入右侧', () => b.text = 'B+')
  await Promise.resolve()
  assert.ok(left.undo())
  assert.equal(a.text, 'A')
  assert.equal(b.text, 'B+')
  assert.deepEqual(right.getStores(), { editor: { text: 'B+' } })
  assert.equal(left.history.nextRedo.origin, '左')
  right.tx('右侧再写', () => b.text += '+')
  await Promise.resolve()
  assert.ok(left.redo())
  assert.equal(a.text, 'A+')
  assert.equal(b.text, 'B++')
  await Promise.resolve()
  assert.deepEqual(counts, [[0, 0], [1, 0], [0, 1], [1, 0]])
  assert.deepEqual(records, [
    ['左', 'tx', 'editor.text'], ['右', 'tx', 'editor.text'], ['左', 'undo', 'editor.text'],
    ['右', 'tx', 'editor.text'], ['左', 'redo', 'editor.text']
  ])
  assert.deepEqual(getStores(), {})
  assert.equal(history.undoCount, 0)
  stop()
  off()
  assert.equal(subscriptions(), 0)
})

test('异常只回滚当前域，另一域嵌入的独立事务仍然有效', () => {
  const a = createTrace(), b = createTrace()
  const x = a.store({ n: 0 }), y = b.store({ n: 0 })
  assert.throws(() => a.tx('外', () => {
    x.n++
    b.tx('内', () => y.n++)
    throw Error('外层失败')
  }), /外层失败/)
  assert.equal(x.n, 0)
  assert.equal(y.n, 1)
  assert.ok(!a.undo() && b.undo())
  assert.equal(y.n, 0)
  a.history.limit = 0
  a.tx('不保留历史', () => x.n++)
  assert.ok(!a.undo() && b.redo())
  assert.equal(b.history.limit, 100)
})

test('销毁局部编辑器只回收该编辑器关联的历史和状态', () => {
  const a = createTrace('A'), b = createTrace('B')
  const permanent = a.store({ n: 0 }, 'permanent')
  const right = b.store({ n: 0 }, 'editor')
  a.tx('常驻', () => permanent.n++)
  b.tx('独立', () => right.n++)
  const stop = effect(() => {
    const item = a.store({ n: 0 }, 'editor')
    a.tx('修改', () => item.n = 9)
    a.tx('再次修改', () => item.n = 10)
    a.undo()
  })
  assert.equal(a.history.redoCount, 1)
  stop()
  assert.deepEqual(a.getStores(), { permanent: { n: 1 } })
  assert.equal(a.history.redoCount, 0)
  assert.equal(a.history.undoCount, 1)
  assert.equal(b.history.undoCount, 1)
  assert.ok(a.undo() && b.undo())
  assert.equal(subscriptions(), 0)
})
