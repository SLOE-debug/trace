import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrace, effect, isolate, raw, subscriptions, track } from '../trace.js'

const methods = ['filter', 'map', 'reduce', 'forEach', 'some', 'every', 'find']
const tick = () => Promise.resolve()

// Look at the actual dependency keys of a real observer. subscriptions() alone counts
// observer/source pairs, so it cannot distinguish one iteration key from 10,000 indices.
function keysFor(array, read) {
  const marker = {}
  const stop = effect(() => {
    track(marker)
    read()
  })
  try {
    for (let edge = marker.j.e; edge; edge = edge[1])
      if (edge[0].x === array) return edge.slice(3)
  } finally { stop() }
}

test('同一个来源的每个键只记一次，清理后不再持有订阅者', () => {
  const source = {}
  const stop = effect(() => {
    for (let i = 0; i < 200; i++) {
      track(source, 'name')
      track(source, 'status')
      track(source, 'color')
    }
  })
  try {
    const edge = source.a
    assert.equal(edge.length, 6)
    assert.deepEqual(edge.slice(3), ['name', 'status', 'color'])
  } finally { stop() }
  assert.equal(source.j, null)
  assert.equal(source.a, null)
  assert.equal(source.u, undefined)
})

for (const method of methods) {
  test(method + ' 在 effect 和原生 getter 中遍历万项只记录一个迭代键', () => {
    const xs = Array.from({ length: 10000 }, (_, i) => i + 1)
    const a = createTrace().store(xs)
    const read = () => a[method](method === 'every' ? Boolean : () => false, 0)
    const b = createTrace().store({ get value() { return read() } })
    const before = subscriptions()
    for (const f of [read, () => b.value]) {
      const keys = keysFor(xs, f)
      assert.ok(keys, '没有订阅数组')
      assert.equal(keys.filter(k => typeof k === 'string' && /^(?:length|\d+)$/.test(k)).length, 0)
      assert.equal(keys.filter(k => k === Symbol.iterator).length, 1)
      // Native map/filter also consult the array's constructor (Symbol.species).
      assert.ok(keys.every(k => k === method || k === Symbol.iterator || k === 'constructor'))
    }
    assert.equal(subscriptions(), before)
  })

  test(method + ' 在稀疏数组上保留回调、接收者、跨域变更及撤销', async () => {
    const item = { n: 2 }, xs = [, item, , { n: 4 }]
    const c = createTrace(), a = c.store(xs, '列表'), b = c.store({ xs }, '镜像')
    const context = {}, before = subscriptions(), log = []
    function read() {
      const seen = []
      function visit(...args) {
        if (method === 'reduce') {
          assert.equal(this, undefined)
          assert.equal(args.shift(), context)
        } else assert.equal(this, context)
        const [x, i, arr] = args
        assert.equal(arr, a)
        if (i === 1) assert.equal(raw(x), item)
        seen.push(i + '=' + x?.n)
        if (method === 'reduce') return context
        return method === 'every'
      }
      const result = a[method](visit, context)
      if (method === 'map') assert.deepEqual(Object.keys(result), Object.keys(xs))
      return seen.join()
    }
    const report = c.store({ get digest() { return read() } })
    const stop = effect(() => { log.push(report.digest) })
    try {
      const verify = async expected => {
        await tick()
        assert.equal(log.at(-1), read())
        assert.equal(log.length, expected)
      }
      await verify(1)
      c.tx('变更', () => { b.xs[1].n++; b.xs[2] = { n: 6 }; delete b.xs[3] })
      await verify(2)
      c.undo()
      await verify(3)
      b.xs.reverse()
      b.xs[1] = item
      await verify(4)
      b.xs.length = 1
      await verify(5)
      b.xs.push(item)
      await verify(6)
    } finally { stop() }
    assert.equal(subscriptions(), before)
  })
}

test('提前结束、无初始值归并、借用方法和遍历中的增删保持原生行为', () => {
  const xs = [, { n: 3 }, { n: 4 }, , { n: 8 }], a = createTrace().store(xs)
  assert.equal(a.find((_, i) => i === 0), undefined)
  let calls = 0
  assert.equal(a.some(() => ++calls === 1), true)
  assert.equal(calls, 1)
  assert.equal(a.every(() => false), false)
  assert.equal(a.find(Boolean), a[1])
  assert.equal(a.filter(Boolean)[0], a[1])
  assert.equal(a.reduce((x, y) => {
    assert.equal(x, a[1])
    assert.notEqual(y, raw(y))
    return x
  }), a[1])
  assert.throws(() => createTrace().store([]).reduce((x, y) => x + y), TypeError)
  assert.deepEqual(a.map.call([1, , 3], x => x * 2), [2, , 6])
  const seen = []
  a.forEach((x, i, src) => {
    seen.push(i)
    if (i === 1) { delete src[2]; src[3] = x; src.push(x) }
  })
  assert.deepEqual(seen, [1, 3, 4])
  a.map = function () { return this[1] }
  assert.equal(a.map(), a[1])
})

test('嵌套遍历、下标 getter、异常退出后独立消费者仍保持精确订阅', async () => {
  const xs = [1, 2, 3]
  Object.defineProperty(xs, 1, { configurable: true, get() { return this.extra } })
  xs.extra = 4
  const a = createTrace().store(xs), base = subscriptions()
  const values = [], first = []
  const stop = effect(() => {
    try { a.forEach(() => { throw Error('中止') }) } catch {}
    a.map((x, i) => {
      if (i === 0) effect(() => { first.push(a[0]) })
      return a.some(n => n === x)
    })
    values.push(a.reduce((n, x) => n + x, 0))
  })
  const outer = []
  try {
    a.extra++
    await tick()
    assert.deepEqual(values, [8, 9])
    assert.deepEqual(first, [1, 1])
  } finally { stop() }
  const off = effect(() => { outer.push(a[0]) })
  try {
    a[2]++
    await tick()
    assert.deepEqual(outer, [1])
  } finally { off() }
  assert.equal(subscriptions(), base)
})

for (const method of ['find', 'some', 'every']) {
  test(method + ' 提前退出只订阅访问到的对象字段，命中位置变化后清除旧依赖', async () => {
    const records = [{ done: true }, { done: true }, { done: false }]
    const a = createTrace(), edits = createTrace()
    const other = edits.store({ records })
    const calls = [], base = subscriptions()
    const s = a.store({
      records,
      get match() {
        const seen = []
        const result = this.records[method]((row, i) => {
          seen.push(i)
          return method === 'every' ? !row.done : row.done
        })
        calls.push(seen)
        return result
      }
    })
    const stop = effect(() => { void s.match })
    try {
      other.records[2].done = true
      await tick()
      assert.deepEqual(calls, [[0]])
      edits.tx('移动命中位置', () => {
        other.records[0].done = false
        other.records[1].done = false
      })
      await tick()
      assert.deepEqual(calls.at(-1), [0, 1, 2])
      if (method === 'find') assert.equal(raw(s.match), records[2])
      else assert.equal(s.match, method === 'some')
      edits.undo()
      await tick()
      other.records[1].done = false
      await tick()
      assert.deepEqual(calls, [[0], [0, 1, 2], [0]])
    } finally { stop() }
    assert.equal(subscriptions(), base)
  })
}

test('嵌套遍历退出后，调用方直接读的下标仍单独登记', () => {
  const records = [3, 4, 5], a = createTrace().store(records)
  const before = subscriptions()
  const keys = keysFor(records, () => {
    a.map(() => a.some(x => x > 3))
    try { a.reduce(() => { throw Error('停止') }) } catch {}
    void a[1]
    void a.length
  })
  assert.equal(keys.filter(k => k === Symbol.iterator).length, 1)
  assert.deepEqual(keys.filter(k => typeof k === 'string' && /^(?:length|\d+)$/.test(k)), ['1', 'length'])
  assert.equal(subscriptions(), before)
})

test('单个订阅者、多人共享和交错退出时，留下的观察者各刷新一次', async () => {
  const c = createTrace(), item = { name: '甲' }, source = c.store(item)
  const other = c.store({ item }), calls = [0, 0, 0, 0], base = subscriptions()
  const watch = i => effect(() => {
    const name = i % 2 ? other.item.name : source.name
    assert.equal(name, item.name)
    calls[i]++
  })
  const stops = [watch(0), watch(1), watch(2)]
  try {
    source.name = '乙'
    await tick()
    stops[0]()
    stops[3] = watch(3)
    other.item.name = '丙'
    stops[1]()
    await tick()
    assert.deepEqual(calls, [2, 2, 3, 2])
    stops[3]()
    source.name = '丁'
    await tick()
    assert.deepEqual(calls, [2, 2, 4, 2])
  } finally { stops.forEach(stop => stop()) }
  assert.equal(subscriptions(), base)
})

test('数组遍历中创建的独立观察者不会误订阅整张表，提前退出后仍能精确读取', async () => {
  const a = createTrace().store([1, 2, 3]), calls = [], base = subscriptions()
  let stop
  const owner = effect(() => {
    a.some((_, i) => {
      if (!i && !stop) stop = isolate(() => effect(() => { calls.push(a[0]) }))
      return true
    })
  })
  try {
    a[2] = 4
    await tick()
    assert.deepEqual(calls, [1])
    a[0]++
    await tick()
    assert.deepEqual(calls, [1, 2])
  } finally { owner(); stop() }
  assert.equal(subscriptions(), base)
})

test('遍历方法保留自身身份，替换覆盖的方法后按原生逻辑更新', async () => {
  const a = createTrace().store([2, 4]), base = subscriptions(), log = []
  assert.equal(a.map, a.map)
  const stop = effect(() => { log.push(a.map(n => n * 2).join(',')) })
  try {
    a.map = function () { return [this[1]] }
    await tick()
    a[0]++
    await tick()
    delete a.map
    await tick()
    assert.deepEqual(log, ['4,8', '4', '6,8'])
  } finally { stop() }
  assert.equal(subscriptions(), base)
})

test('缓存属性类别时不执行 getter，跨容器删除、改成数据字段、撤销后仍保留原访问器', async () => {
  let reads = 0
  const rawItem = { n: 4, get total() { reads++; return this.n * 2 } }
  const c = createTrace(), a = c.store(rawItem), b = c.store({ rawItem })
  const values = [], base = subscriptions()
  assert.equal(a.n, 4)
  assert.equal(reads, 0)
  const off = effect(() => { values.push(a.total) })
  try {
    assert.equal(a.total, 8)
    assert.equal(reads, 1)
    c.tx('更换字段', () => {
      delete b.rawItem.total
      b.rawItem.total = 50
    })
    await tick()
    b.rawItem.n++
    await tick()
    assert.deepEqual(values, [8, 50])
    c.undo()
    await tick()
    assert.equal(b.rawItem.total, 10)
    c.redo()
    await tick()
    assert.deepEqual(values, [8, 50, 10, 50])
    assert.equal(b.rawItem.total, 50)
  } finally { off() }
  assert.equal(subscriptions(), base)
})

test('字段缓存能区分原型同名字段、空原型和符号 getter', async () => {
  for (const proto of [null, Object.prototype]) {
    const key = Symbol('工时')
    const original = Object.create(proto, {
      n: { value: 2, writable: true },
      constructor: { get() { return this.n + 1 } },
      ['__proto__']: { value: '标签', writable: true },
      toString: { value: '说明' },
      [key]: { get() { return this.constructor * this.n } }
    })
    const a = createTrace().store(original), b = createTrace().store({ item: original })
    const seen = [], base = subscriptions()
    const stop = effect(() => { seen.push([a.__proto__, a.toString, a[key]]) })
    try {
      b.item.__proto__ = '进度'
      b.item.n = 3
      await tick()
      assert.deepEqual(seen, [['标签', '说明', 6], ['进度', '说明', 12]])
      assert.equal(Object.getPrototypeOf(original), proto)
      assert.equal(b.item[key], 12)
    } finally { stop() }
    assert.equal(subscriptions(), base)
  }
})

test('宽对象的万键读取保持去重，缩小范围后旧键不再触发更新', async () => {
  const original = Object.fromEntries(Array.from({ length: 10000 }, (_, i) => [i, i]))
  const c = createTrace(), dict = c.store(original), mirror = c.store({ dict: original })
  const state = c.store({ all: true }), base = subscriptions(), values = [], marker = {}
  const stop = effect(() => {
    track(marker)
    if (state.all) {
      const sum = Object.values(dict).reduce((a, b) => a + b, 0)
      values.push(sum + dict[9000] - dict[9000])
    } else values.push(dict[1])
  })
  try {
    let edge = marker.j.e
    while (edge[0].x !== original) edge = edge[1]
    // Include the ownKeys signal as well as each field, but not repeated reads.
    assert.equal(edge.wide?.size, 10001)
    assert.equal(edge.length, 3)
    c.tx('修改宽对象', () => {
      mirror.dict[9999]++
      delete mirror.dict[100]
    })
    await tick()
    c.undo()
    await tick()
    state.all = false
    await tick()
    mirror.dict[9000]++
    await tick()
    assert.deepEqual(values, [49995000, 49994901, 49995000, 1])
    assert.deepEqual([...edge.wide], ['1'])
    mirror.dict[1] = -1
    await tick()
    assert.equal(values.at(-1), -1)
  } finally { stop() }
  assert.equal(subscriptions(), base)
})
