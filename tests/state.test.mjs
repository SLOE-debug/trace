import test from 'node:test'
import assert from 'node:assert/strict'
import {
  store, tx, effect, history, undo, redo, onTrace, getStores, subscriptions
} from '../trace.js'

const tick = () => Promise.resolve()

test('懒代理保持对象身份，只代理普通对象和数组', () => {
  class Part {}
  const skip = [new Date(), new Map(), new Set(), /a/, () => 1, new Part()]
  let reads = 0
  const item = { get text() { reads++; return 'ok' } }
  const s = store({ skip, item, list: [item] })
  assert.equal(reads, 0)
  assert.notEqual(s.item, item)
  assert.equal(s.item, s.list[0])
  for (const [i, value] of skip.entries()) assert.equal(s.skip[i], value)
  assert.equal(reads, 0)
})

test('多层 getter 延迟求值、缓存，分支改变时重新收集依赖', async () => {
  let calls = 0
  const s = store({
    yes: true, a: 1, b: 2,
    get choice() { calls++; return this.yes ? this.a : this.b },
    get doubled() { return 2 * this.choice }
  })
  assert.equal(calls, 0)
  const values = []
  const stop = effect(() => values.push(s.doubled))
  assert.equal(s.choice, 1)
  s.b++
  await tick()
  assert.deepEqual(values, [2])
  assert.equal(s.doubled, 2)
  assert.equal(calls, 1)
  s.a = 5
  assert.equal(s.doubled, 10)
  s.yes = false
  await tick()
  s.a++
  await tick()
  assert.deepEqual(values, [2, 6])
  assert.equal(calls, 3)
  stop()
  assert.equal(subscriptions(), 0)
})

test('直接修改只合并刷新，事务和撤销重做都有可观察的完整路径', async () => {
  const s = store({ items: [{ id: 1, status: '待处理' }], query: '' }, 'board')
  const traces = [], values = []
  const off = onTrace((record, stats) => {
    traces.push(record)
    assert.ok(stats.ms >= 0 && stats.subscriptions > 0)
  })
  const stop = effect(() => values.push([
    s.items[0].status, s.query, history.canUndo, history.canRedo
  ]))
  s.query = '观'
  s.query = '观察'
  await tick()
  assert.equal(history.undoCount, 0)
  assert.equal(values.length, 2)
  assert.equal(tx('推进', () => {
    s.items[0].status = '进行中'
    s.items[0].status = '已完成'
    return 7
  }), 7)
  assert.equal(history.undoCount, 1)
  assert.equal(values.length, 2)
  await tick()
  assert.deepEqual(values.at(-1), ['已完成', '观察', true, false])
  const record = history.entries.at(-1)
  assert.equal(record.label, '推进')
  assert.ok(record.id > 0 && Number.isInteger(record.timestamp))
  assert.deepEqual(record.patches, [
    { path: 'board.items.0.status', oldVal: '待处理', newVal: '进行中' },
    { path: 'board.items.0.status', oldVal: '进行中', newVal: '已完成' }
  ])
  assert.throws(() => { record.patches[0].oldVal = 1 }, TypeError)
  assert.throws(() => { getStores().board.items[0].status = '坏值' }, TypeError)
  assert.ok(undo())
  s.query = ''
  await tick()
  assert.deepEqual(values.at(-1), ['待处理', '', false, true])
  assert.ok(redo())
  await tick()
  assert.equal(s.items[0].status, '已完成')
  assert.deepEqual(traces.map(x => x.type), ['write', 'write', 'tx', 'undo', 'write', 'redo'])
  assert.equal(traces[3].patches[0].newVal, '进行中')
  stop()
  off()
})

test('嵌套事务可以只回滚内层，失败不会污染历史或暴露半成品', async () => {
  const s = store({ count: 0, item: { v: 1 } })
  const frames = []
  const stop = effect(() => frames.push([s.count, s.item.v, Object.keys(s.item)]))
  const n = history.undoCount
  tx('外层', () => {
    s.count = 1
    assert.throws(() => tx('内层', () => {
      s.count++
      s.item.v = 5
      delete s.item.v
      s.item.added = undefined
      throw Error('撤回')
    }))
    assert.equal(s.count, 1)
    assert.deepEqual(s.item, { v: 1 })
    tx('确定', () => { s.item.v++ })
  })
  await tick()
  assert.equal(history.undoCount, n + 1)
  assert.deepEqual(frames, [[0, 1, ['v']], [1, 2, ['v']]])
  undo()
  assert.throws(() => tx('失败', () => {
    s.item = { v: 8 }
    s.item.v = 20
    s.count = 9
    throw Error('失败')
  }))
  await tick()
  assert.deepEqual(s, { count: 0, item: { v: 1 } })
  assert.equal(history.undoCount, n)
  assert.ok(history.canRedo)
  tx('新分支', () => { s.count++ })
  assert.equal(redo(), false)
  stop()
})

test('数组增删、排序、稀疏索引和截断可逆，并保留移动后路径', async () => {
  const s = store({ list: [{id: 1}, {id: 2}, {id: 3}] }, 'array')
  const first = s.list[0], states = []
  const stop = effect(() => states.push(s.list.map(x => x.id).join(',')))
  tx('改序', () => {
    s.list.reverse()
    first.id = 8
    s.list.splice(1, 1, {id: 4}, {id: 5})
    s.list.push({id: 9})
    s.list[7] = {id: 6}
  })
  assert.ok(history.entries.at(-1).patches.some(p => p.path === 'array.list.2.id'))
  await tick()
  assert.equal(states.at(-1), '3,4,5,8,9,,,6')
  tx('截断', () => { s.list.length = 1 })
  assert.equal(s.list.length, 1)
  undo()
  assert.equal(s.list.length, 8)
  assert.equal(6 in s.list, false)
  undo()
  await tick()
  assert.equal(first, s.list[0])
  assert.equal(states.at(-1), '1,2,3')
  redo()
  redo()
  await tick()
  assert.equal(states.at(-1), '3')
  assert.throws(() => tx('异常', () => {
    s.list.unshift({id: 5})
    s.list.pop()
    throw Error('失败')
  }))
  assert.deepEqual(s.list, [{ id: 3 }])
  stop()
})

test('effect 清理在重跑前执行，销毁后取消已排队的父子订阅', async () => {
  const s = store({ show: true, n: 1 })
  const log = []
  const stop = effect(() => {
    if (s.show) effect(() => {
      log.push(s.n)
      return () => log.push('子清理')
    })
    return () => log.push('父清理')
  })
  s.n++
  await tick()
  s.show = false
  s.n++
  await tick()
  s.show = true
  stop()
  stop()
  await tick()
  assert.deepEqual(log, [1, '子清理', 2, '子清理', '父清理', '父清理'])
  assert.equal(subscriptions(), 0)
})

test('保存到深层对象的引用跟随父项移动，快照不会跟着后续写入变化', () => {
  const s = store({ items: [{ child: { value: 1 } }, { child: { value: 2 } }] }, 'deep')
  const child = s.items[0].child
  tx('移动并修改', () => {
    s.items.reverse()
    child.value++
  })
  const patches = history.entries.at(-1).patches
  assert.deepEqual(patches.at(-1), { path: 'deep.items.1.child.value', oldVal: 1, newVal: 2 })
  assert.equal(patches[0].oldVal.child.value, 1)
  undo()
  assert.equal(child, s.items[0].child)
  assert.equal(child.value, 1)
})

test('只读接口不会把 Date、Map 等原生对象的可变引用交给面板', () => {
  const s = store({ when: new Date(0), meta: new Map([['k', 1]]) }, 'native')
  const snap = getStores().native
  snap.when.setTime(100)
  snap.meta.set('k', 2)
  assert.equal(s.when.getTime(), 0)
  assert.equal(s.meta.get('k'), 1)
})

test('执行失败的 effect 也清理已建立的子订阅', () => {
  const s = store({ n: 1 })
  const count = subscriptions()
  assert.throws(() => effect(() => {
    void s.n
    effect(() => { void s.n })
    throw Error('失败')
  }))
  assert.equal(subscriptions(), count)
})

test('多个消费者共享 getter 依赖，空闲时保留缓存并解除订阅', async () => {
  let reads = 0
  const s = store({
    flag: true, x: 2, y: 5, other: 0,
    get source() { reads++; return this.flag ? this.x : this.y },
    get result() { return this.source * 2 }
  })
  assert.equal(s.result, 4)
  s.other++
  assert.equal(s.result, 4)
  assert.equal(reads, 1)
  let a, b
  const first = effect(() => { a = s.result })
  const n = subscriptions()
  const second = effect(() => { b = s.result })
  assert.equal(subscriptions(), n + 1)
  s.x++
  s.x++
  assert.equal(reads, 1)
  await tick()
  assert.deepEqual([a, b, reads], [8, 8, 2])
  first()
  s.flag = false
  await tick()
  s.x = 100
  await tick()
  assert.deepEqual([a, b, reads], [8, 10, 3])
  second()
  assert.equal(subscriptions(), 0)
  s.y++
  assert.equal(s.result, 12)
  assert.equal(subscriptions(), 0)
})

test('删除计算属性可撤销，并恢复原来的 getter 及依赖', async () => {
  const s = store({ a: 1, get b() { return this.a + 1 } })
  const values = []
  const stop = effect(() => values.push(s.b))
  tx('删除字段', () => { delete s.b })
  await tick()
  s.a = 2
  await tick()
  assert.deepEqual(values, [2, undefined])
  undo()
  await tick()
  assert.equal(typeof Object.getOwnPropertyDescriptor(s, 'b').get, 'function')
  s.a = 3
  await tick()
  assert.deepEqual(values, [2, undefined, 3, 4])
  stop()
  assert.equal(subscriptions(), 0)
})
