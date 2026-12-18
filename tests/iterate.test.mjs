import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrace, effect, notify, raw, subscriptions, track } from '../trace.js'

test('迭代槽和定点读取相互独立，跨域替换、空洞、撤销和长度变化只刷新相关消费者', async () => {
  const c = createTrace(), original = [{ id: 1 }, , { id: 3 }]
  const a = c.store({ list: original, get ids() { return [...this.list].map(n => n?.id).join() } }, '甲')
  const b = c.store({ shared: a.list }, '乙')
  const logs = [[], [], [], [], []]
  const base = subscriptions()
  const stop = effect(() => {
    const reads = [
      () => a.ids,
      () => a.list[0]?.id,
      () => Object.keys(a.list).join(),
      () => [...a.list.values()].map(n => n?.id).join(),
      () => a.list.length
    ]
    reads.forEach((read, i) => effect(() => { logs[i].push(read()) }))
  })
  try {
    const count = () => logs.map(x => x.length)
    const tick = async (ids, calls) => {
      assert.equal(a.ids, ids)
      await Promise.resolve()
      assert.equal(logs[0].at(-1), ids)
      assert.equal(logs[3].at(-1), ids)
      assert.deepEqual(count(), calls)
    }
    await tick('1,,3', [1, 1, 1, 1, 1])
    c.tx('异域替换', () => { b.shared[2] = { id: 4 } })
    await tick('1,,4', [2, 1, 1, 2, 1])
    c.undo()
    await tick('1,,3', [3, 1, 1, 3, 1])
    b.shared[1] = { id: 2 }
    await tick('1,2,3', [4, 1, 2, 4, 1])
    delete b.shared[0]
    await tick(',2,3', [5, 2, 3, 5, 1])
    b.shared.length = 4
    await tick(',2,3,', [6, 2, 3, 6, 2])
    b.shared.length = 1
    await tick('', [7, 2, 4, 7, 3])
    b.shared.label = '其他字段'
    await tick('', [7, 2, 5, 7, 3])
  } finally { stop() }
  assert.equal(subscriptions(), base)
})

test('下标访问器保留 this，迭代时索引和跨域对象路径正确，标准迭代器读到中途追加项', async () => {
  const c = createTrace()
  const child = { id: 2 }
  const xs = [0, child]
  Object.defineProperty(xs, 0, { get() { return this.flag }, enumerable: true, configurable: true })
  xs.flag = 11
  const a = c.store(xs, '队列')
  const mirror = c.store({ xs }, '副本')
  const log = [], base = subscriptions()
  const stop = effect(() => { log.push(a[0] + ':' + [...a][0]) })
  try {
    const it = a[Symbol.iterator]()
    assert.equal(it.next().value, 11)
    mirror.xs.push(13)
    const second = it.next().value
    assert.equal(second, a[1])
    assert.equal(raw(second), child)
    assert.deepEqual([...it], [13])
    mirror.xs.flag = 12
    await Promise.resolve()
    assert.deepEqual(log, ['11:11', '12:12'])
    c.tx('改名', () => { for (const x of a) if (x === second) x.id++ })
    assert.equal(c.history.entries.at(-1).patches[0].path, '队列.1.id')
    c.undo()
    assert.equal(child.id, 2)
  } finally { stop() }
  assert.equal(subscriptions(), base)
})

test('自定义数组迭代器保留，取消订阅后旧数组不再触发', async () => {
  const c = createTrace(), list = [3, 4]
  list[Symbol.iterator] = function* () { yield this[1]; yield this[0] }
  const a = c.store({ list }), old = a.list
  const log = [], base = subscriptions()
  const stop = effect(() => { log.push([...a.list].join()) })
  try {
    old[1]++
    await Promise.resolve()
    a.list = [7, 8]
    await Promise.resolve()
    old[0]++
    await Promise.resolve()
    assert.deepEqual(log, ['4,3', '5,3', '7,8'])
  } finally { stop() }
  assert.equal(subscriptions(), base)
})

test('重复引用同一小计的多层 getter 只转发一次底层依赖，失活时缓存仍会更新', async () => {
  let reads = 0, n = 1, value
  const source = new Proxy({}, {
    get(o, k, receiver) { reads++; return Reflect.get(o, k, receiver) }
  })
  const c = createTrace(), depth = 14, base = subscriptions()
  let sum = c.store({ get total() { track(source); return n } })
  for (let i = 0; i < depth; i++) {
    const prev = sum
    sum = c.store({ get total() { return prev.total + prev.total } })
  }
  const stop = effect(() => { value = sum.total })
  try {
    assert.equal(value, 2 ** depth)
    n++
    notify(source)
    await Promise.resolve()
    assert.equal(value, 2 ** (depth + 1))
    assert.ok(reads < 1000, '共享输入随重复引用成倍展开')
  } finally { stop() }
  n++
  notify(source)
  assert.equal(sum.total, n * 2 ** depth)
  assert.equal(subscriptions(), base)
})
test('截断稀疏数组也会通知不可枚举的下标，并在撤销和失败时恢复原描述符', async () => {
  const list = Array(12), c = createTrace(), baseline = subscriptions()
  const descriptor = { value: 41, configurable: true, writable: true, enumerable: false }
  Object.defineProperty(list, '9', descriptor)
  const a = c.store({ list }, '甲'), b = c.store(list, '乙')
  const seen = []
  const stop = effect(() => { seen.push(b[9]) })
  try {
    c.tx('截短', () => { a.list.length = 3 })
    await Promise.resolve()
    assert.deepEqual(seen, [41, undefined])
    assert.deepEqual(c.history.entries[0].patches.map(p => p.path), ['甲.list.9', '甲.list.length'])
    assert.ok(c.undo())
    await Promise.resolve()
    assert.deepEqual(seen, [41, undefined, 41])
    assert.equal(list.length, 12)
    assert.deepEqual(Object.getOwnPropertyDescriptor(list, '9'), descriptor)
    assert.throws(() => c.tx('失败', () => { b.length = 0; throw Error('模拟失败') }), /模拟失败/)
    assert.deepEqual(Object.getOwnPropertyDescriptor(list, '9'), descriptor)
    assert.equal(list.length, 12)
  } finally { stop() }
  assert.equal(subscriptions(), baseline)
})
