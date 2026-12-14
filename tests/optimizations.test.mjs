import test from 'node:test'
import assert from 'node:assert/strict'
import { store, effect, selector, subscriptions, history, tx, undo, redo, onTrace } from '../trace.js'

test('一万行切换选中值只唤醒旧行和新行，卸载释放所有订阅', async () => {
  const s = store({ current: 10 })
  const calls = []
  const start = subscriptions()
  const stop = effect(() => {
    const selected = selector(() => s.current)
    for (let id = 0; id < 10000; id++) effect(() => calls.push([id, selected(id)]))
  })
  assert.equal(calls.length, 10000)
  assert.equal(subscriptions(), start + 10001)
  calls.length = 0
  s.current = 5000
  s.current = 9999
  await Promise.resolve()
  assert.deepEqual(calls, [[10, false], [9999, true]])
  calls.length = 0
  s.current = null
  await Promise.resolve()
  assert.deepEqual(calls, [[9999, false]])
  stop()
  assert.equal(subscriptions(), start)
})

test('预热后的普通读取不再探测描述符，稳定依赖更新不拆装 Map', async () => {
  const s = store({ id: 1, a: 0, b: 0, flag: true })
  let count = 0, sum = 0
  const stop = effect(() => {
    count++
    sum = s.flag ? s.a + s.id : s.b
  })
  const get = Object.getOwnPropertyDescriptor
  const set = Map.prototype.set, del = Map.prototype.delete
  let touched = 0
  try {
    Object.getOwnPropertyDescriptor = function (...args) { touched++; return get(...args) }
    Map.prototype.set = function (...args) { touched++; return set.apply(this, args) }
    Map.prototype.delete = function (...args) { touched++; return del.apply(this, args) }
    for (let i = 0; i < 20000; i++) void s.id
    for (let i = 0; i < 10; i++) {
      s.a++
      await Promise.resolve()
    }
  } finally {
    Object.getOwnPropertyDescriptor = get
    Map.prototype.set = set
    Map.prototype.delete = del
  }
  assert.equal(touched, 0)
  assert.equal(sum, 11)
  s.flag = false
  await Promise.resolve()
  s.a++
  await Promise.resolve()
  assert.equal(count, 12)
  s.b = 42
  await Promise.resolve()
  assert.equal(sum, 42)
  stop()
  assert.equal(subscriptions(), 0)
})

test('普通写入无人监听时不构造路径或遍历快照，开启追踪才记录', async () => {
  let scans = 0, paths = 0
  const name = { toString() { paths++; return 'quiet' } }
  const obj = new Proxy({ title: '小计' }, {
    ownKeys(o) { scans++; return Reflect.ownKeys(o) }
  })
  const s = store({ x: null }, name)
  s.x = obj
  assert.equal(scans, 0)
  assert.equal(paths, 0)
  const events = []
  const off = onTrace(record => events.push(record))
  s.x = 5
  await Promise.resolve()
  off()
  assert.equal(scans, 1)
  assert.equal(paths, 1)
  assert.deepEqual(events[0].patches[0], { path: 'quiet.x', oldVal: { title: '小计' }, newVal: 5 })
  s.x = obj
  assert.equal(scans, 1)
  assert.equal(paths, 1)
  assert.equal(history.undoCount, 0)
})

test('历史总容量默认一百步，缩小立即淘汰，零容量仍支持自动回滚', async () => {
  const s = store({ n: 0 })
  assert.equal(history.limit, 100)
  for (let i = 1; i <= 120; i++) tx('操作' + i, () => s.n++)
  assert.equal(history.undoCount, 100)
  assert.equal(history.entries[0].label, '操作21')
  assert.ok(undo() && undo())
  const values = []
  const stop = effect(() => values.push([history.limit, history.undoCount, history.redoCount]))
  history.limit = 3
  await Promise.resolve()
  assert.deepEqual(values, [[100, 98, 2], [3, 3, 0]])
  assert.equal(history.entries[0].label, '操作116')
  assert.ok(undo() && undo() && undo())
  assert.equal(undo(), false)
  assert.equal(s.n, 115)
  history.limit = 2
  assert.equal(history.redoCount, 2)
  assert.ok(redo() && redo())
  assert.equal(s.n, 117)
  assert.throws(() => { history.limit = -1 }, RangeError)
  assert.throws(() => { history.limit = 1.1 }, RangeError)
  history.limit = 0
  tx('关闭历史', () => s.n++)
  assert.equal(history.canUndo || history.canRedo, false)
  assert.throws(() => tx('失败', () => { s.n = -1; throw Error('测试') }))
  assert.equal(s.n, 118)
  history.limit = 100
  stop()
  assert.equal(subscriptions(), 0)
})

test('独立 selector 在最后一个消费者停止后休眠，再使用时读取最新值', async () => {
  const state = store({ current: 1 })
  const current = selector(() => state.current)
  const baseline = subscriptions()
  let value
  assert.equal(baseline, 0)
  const first = effect(() => { value = current(1) })
  assert.ok(value)
  first()
  assert.equal(subscriptions(), baseline)
  state.current = 2
  assert.equal(current(1), false)
  const next = effect(() => { value = current(1) })
  assert.equal(value, false)
  state.current = 1
  await Promise.resolve()
  assert.equal(value, true)
  next()
  assert.equal(subscriptions(), baseline)
})

test('首次求值异常的 getter 不泄漏，恢复后可重新计算', () => {
  const state = store({
    ready: false,
    get source() {
      if (!this.ready) throw Error('未就绪')
      return 7
    },
    get doubled() { return this.source * 2 }
  })
  assert.throws(() => effect(() => state.doubled), /未就绪/)
  assert.equal(subscriptions(), 0)
  assert.throws(() => state.doubled, /未就绪/)
  assert.equal(subscriptions(), 0)
  state.ready = true
  assert.equal(state.doubled, 14)
  assert.equal(subscriptions(), 0)
})

test('effect 修改自己读取的字段不会自行循环触发', async () => {
  const s = store({ n: 0 })
  const stop = effect(() => {
    if (s.n < 5) s.n++
  })
  await Promise.resolve()
  assert.equal(s.n, 1)
  stop()
  assert.equal(subscriptions(), 0)
})

test('空闲计算属性分开读取时，外层可识别内层的新缓存与已删除字段', () => {
  const s = store({
    a: 1,
    get n() { return (this.a ?? 0) + 1 },
    get y() { return this.n + 1 }
  })
  assert.equal(s.y, 3)
  s.a = 3
  assert.equal(s.n, 4)
  assert.equal(s.y, 5)
  delete s.a
  assert.equal(s.n, 1)
  assert.equal(s.y, 2)
  s.a = 8
  assert.equal(s.y, 10)
  assert.equal(subscriptions(), 0)
})

test('在原生 getter 里使用 selector，休眠后仍能拿到当前值', async () => {
  const s = store({ current: 1 })
  const selected = selector(() => s.current)
  const row = store({ get current() { return selected(1) } })
  assert.equal(row.current, true)
  s.current = 2
  assert.equal(row.current, false)
  let current
  const stop = effect(() => { current = row.current })
  s.current = 1
  await Promise.resolve()
  assert.equal(current, true)
  stop()
  assert.equal(subscriptions(), 0)
})
