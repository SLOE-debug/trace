import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrace, effect, subscriptions } from '../trace.js'
import { cards, seed, operations, shape, observeList } from './array-cases.js'

function fixture(t) {
  const records = cards(), expected = cards(), oracle = seed(expected), list = seed(records)
  const c = createTrace('array')
  const a = c.store(observeList(list, records[0]), 'first')
  const b = c.store(observeList(a.items, records[0]), 'second')
  const expectedStore = observeList(oracle, expected[0])
  const base = subscriptions(), states = [a, b].map(s => {
    const seen = { count: 0 }
    t.after(effect(() => { seen.count++; seen.shape = shape(s.items) }))
    t.after(effect(() => { seen.fromGetter = s.digest; seen.total = s.total }))
    t.after(effect(() => { seen.keys = Object.keys(s.items) }))
    t.after(effect(() => { seen.size = s.items.length }))
    t.after(effect(() => { seen.found = s.found }))
    return seen
  })
  t.after(() => assert.equal(subscriptions(), base))

  async function verify(phase, wanted = expectedStore) {
    for (const s of [a, b]) {
      assert.equal(s.digest, wanted.digest, '同步 getter ' + phase)
      assert.equal(s.total, wanted.total, '同步总和 ' + phase)
    }
    await Promise.resolve()
    for (const state of states) {
      assert.equal(state.shape, wanted.digest, 'effect ' + phase)
      assert.equal(state.fromGetter, wanted.digest, 'getter ' + phase)
      assert.deepEqual(state.keys, Object.keys(wanted.items), '枚举 ' + phase)
      assert.equal(state.size, wanted.items.length, '长度 ' + phase)
      assert.equal(state.total, wanted.total, '总和 ' + phase)
      assert.deepEqual(state.found, wanted.found, '按对象查找 ' + phase)
    }
    for (const [i, item] of wanted.items.entries()) {
      if (item) assert.equal(a.items[i].id, records[item.id - 1].id)
    }
  }
  return { c, a, b, states, records, expected, oracle, verify }
}

for (const [label, operation] of operations) {
  test('Array · ' + label + ' · 共享数组、即时计算、批处理、撤销重做和失败回滚', async t => {
    const { c, a, b, states, records, expected, oracle, verify } = fixture(t)
    const first = seed(expected)
    const before = observeList(first, expected[0])
    const titles = expected.map(p => p.title)
    const originals = [...a.items]
    c.tx(label, () => operation(a.items, records))
    operation(oracle, expected)
    const edited = expected.map(p => p.title)
    await verify('提交')
    assert.deepEqual(states.map(s => s.count), [2, 2])
    assert.ok(c.history.entries[0].patches.every(p => p.path.startsWith('first.items.')))
    assert.ok(c.undo())
    expected.forEach((p, i) => { p.title = titles[i] })
    await verify('撤销', before)
    originals.forEach((item, i) => assert.equal(a.items[i], item))
    assert.ok(c.redo())
    expected.forEach((p, i) => { p.title = edited[i] })
    await verify('重做')
    c.undo()
    expected.forEach((p, i) => { p.title = titles[i] })
    await verify('回到起点', before)
    assert.throws(() => c.tx('失败', () => {
      operation(b.items, records)
      void a.digest
      throw Error('失败')
    }), /失败/)
    await verify('失败回滚', before)
    assert.ok(!c.history.canUndo && c.history.canRedo)
    operation(b.items, records)
    expected.forEach((p, i) => { p.title = edited[i] })
    await verify('非事务写入')
    assert.ok(!c.history.canUndo)
  })
}

test('Array · 原对象、本地代理、异域代理、嵌入代理查找语义，负索引、空洞、NaN', async t => {
  const c = createTrace()
  const x = { id: 1 }, y = { id: 2 }
  const remote = createTrace().store({ x })
  const a = c.store([remote.x, , y, x, NaN])
  const b = c.store({ a, x })
  for (const array of [a, b.a]) for (const needle of [x, remote.x, a[0], b.x]) {
    assert.equal(array.indexOf(needle), 0)
    assert.equal(array.indexOf(needle, 1), 3)
    assert.equal(array.indexOf(needle, -1), -1)
    assert.equal(array.lastIndexOf(needle), 3)
    assert.equal(array.lastIndexOf(needle, -3), 0)
    assert.equal(array.includes(needle, 3), true)
    assert.equal(array.includes(needle, 4), false)
  }
  assert.equal(a.includes(undefined), true)
  assert.equal(a.indexOf(undefined), -1)
  assert.equal(a.includes(NaN), true)
  assert.equal(a.indexOf(NaN), -1)
  assert.equal(a.indexOf({ id: 1 }), -1)
  const values = []
  t.after(effect(() => { values.push([a.indexOf(x), a.includes(y)]) }))
  b.a.splice(b.a.indexOf(x), 1)
  b.a.splice(b.a.indexOf(y), 1)
  await Promise.resolve()
  assert.deepEqual(values, [[0, true], [1, false]])
})

test('Array · 非法长度不破坏原值，自定义键不改变长度或被误删', () => {
  const c = createTrace(), a = c.store([1, , 3])
  for (const key of ['01', '-1', '1.3', '4294967295']) a[key] = key
  assert.equal(a.length, 3)
  for (const v of [-1, 2.1, 2 ** 32, NaN]) assert.throws(() => { a.length = v }, RangeError)
  c.tx('稀疏截断', () => { a.length = '1' })
  assert.equal(a.length, 1)
  c.undo()
  assert.equal(a.length, 3)
  assert.equal(1 in a, false)
  for (const key of ['01', '-1', '1.3', '4294967295']) assert.equal(a[key], key)
})

test('Array · 以固定种子连续比对原生数组，回放完整历史', async t => {
  const { c, a, b, records, expected, oracle, verify } = fixture(t)
  let random = 7
  const pick = n => (random = random * 16807 % 2147483647) % n
  const all = []
  c.history.limit = 800
  for (let i = 0; i < 600; i++) {
    const op = pick(13), first = pick(12), second = pick(12), id = pick(9)
    const change = (xs, items) => {
      const item = items[id]
      switch (op) {
        case 0: xs.push(item); break
        case 1: xs.unshift(item); break
        case 2: xs.splice(first, second % 4, item); break
        case 3: xs.reverse(); break
        case 4: xs.sort((x, y) => x.id - y.id); break
        case 5: xs.fill(item, first, second); break
        case 6: xs.copyWithin(first, second); break
        case 7: xs.length = first; break
        case 8: delete xs[first]; break
        case 9: xs[first] = item; break
        case 10: xs.pop(); break
        case 11: xs.shift(); break
        case 12: if (xs[first]) xs[first].title += '!'; break
      }
    }
    const prev = shape(oracle), depth = c.history.undoCount
    c.tx('第 ' + i + ' 步', () => change((i % 2 ? a : b).items, records))
    change(oracle, expected)
    if (depth !== c.history.undoCount) all.push([prev, shape(oracle)])
    await verify(String(i))
  }
  for (const [prev] of all.toReversed()) {
    assert.ok(c.undo())
    await Promise.resolve()
    assert.equal(b.digest, prev)
  }
  for (const [, next] of all) {
    assert.ok(c.redo())
    await Promise.resolve()
    assert.equal(a.digest, next)
  }
})

test('Array · 最大稀疏索引按已有槽位截断，保留空洞和非索引属性', () => {
  const c = createTrace()
  const a = c.store([])
  a[4294967294] = 4
  a[4294967295] = 5
  assert.equal(a.length, 4294967295)
  c.tx('截断', () => { a.length = '1' })
  assert.equal(a.length, 1)
  assert.equal(a[4294967295], 5)
  assert.equal(c.history.entries[0].patches.at(-1).newVal, 1)
  c.undo()
  assert.equal(a.length, 4294967295)
  assert.equal(a[4294967294], 4)
  assert.equal(0 in a, false)
})
