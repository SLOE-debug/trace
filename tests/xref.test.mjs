import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrace, effect, onTrace, raw as identity, subscriptions } from '../trace.js'

const tick = () => Promise.resolve()

test('xref · 共享原始对象、代理入参和同域别名同步，日志只记写入入口', async t => {
  const c = createTrace('共用')
  const raw = { n: 1, get twice() { return this.n * 2 } }
  const left = c.store({ item: raw, again: raw }, 'left')
  const right = c.store({ rows: [raw] }, 'right')
  const mirror = c.store({ current: left.item }, 'mirror')
  assert.equal(identity(mirror.current), raw)
  assert.equal(identity(right.rows[0]), identity(left.again))
  assert.equal(identity(42), 42)
  const output = [[], [], []], log = []
  t.after(onTrace(r => log.push(r)))
  const stops = [
    effect(() => { output[0].push(left.again.n) }),
    effect(() => { output[1].push(right.rows[0].twice) }),
    effect(() => { output[2].push(mirror.current.n + mirror.current.twice) })
  ]
  t.after(() => stops.forEach(stop => stop()))
  c.tx('跨入口修改', () => {
    left.item.n = 2
    right.rows[0].n++
    mirror.current.n++
    left.again.n++
  })
  await tick()
  assert.deepEqual(output, [[1, 5], [2, 10], [3, 15]])
  assert.deepEqual(log[0].patches.map(p => p.path), ['left.item.n', 'right.rows.0.n', 'mirror.current.n', 'left.again.n'])
  c.tx('只改左边', () => { left.item.n = 8 })
  await tick()
  assert.deepEqual(output.map(a => a.at(-1)), [8, 16, 24])
  c.undo()
  await tick()
  assert.deepEqual(output.map(a => a.at(-1)), [5, 10, 15])
  c.redo()
  await tick()
  assert.throws(() => c.tx('撤回', () => {
    mirror.current.n = 40
    assert.equal(right.rows[0].twice, 80)
    throw Error('撤回')
  }), /撤回/)
  await tick()
  assert.deepEqual(output.map(a => a.at(-1)), [8, 16, 24])
  assert.deepEqual(log.map(r => r.type), ['tx', 'tx', 'undo', 'redo', 'rollback'])
  assert.equal(c.history.undoCount, 2)
})

test('xref · 分开的撤销域共享通知，空闲 getter、增删字段、换引用与退订', async t => {
  const a = createTrace('A'), b = createTrace('B')
  const seed = { n: 1 }
  const l = a.store(seed, 'source')
  const r = b.store({ child: l, get value() { return this.child.n ?? -1 } }, 'view')
  const seen = []
  assert.equal(r.value, 1)
  a.tx('写', () => l.n++)
  assert.equal(r.value, 2)
  const stop = effect(() => { seen.push([r.value, 'n' in r.child, Object.keys(r.child)]) })
  t.after(stop)
  b.tx('删', () => { delete r.child.n })
  await tick()
  assert.equal(l.n, undefined)
  b.undo()
  await tick()
  a.undo()
  await tick()
  assert.deepEqual(seen, [[2, true, ['n']], [-1, false, []], [2, true, ['n']], [1, true, ['n']]])
  r.child = { n: 19 }
  await tick()
  a.redo()
  await tick()
  assert.equal(seen.length, 5)
  assert.equal(r.value, 19)
  assert.equal(b.history.redoCount, 1)
  stop()
  assert.equal(subscriptions(), 0)
})

test('xref · 同一对象多个入口的 getter 删除、恢复和重新计算', async t => {
  const c = createTrace()
  const raw = { text: '甲', get title() { return this.text + '!' } }
  const x = c.store(raw), y = c.store(raw)
  const seen = []
  t.after(effect(() => { seen.push(y.title) }))
  c.tx('删计算属性', () => { delete x.title })
  await tick()
  x.title = '改为普通字段'
  await tick()
  c.undo()
  await tick()
  x.text = '乙'
  await tick()
  assert.deepEqual(seen, ['甲!', undefined, '改为普通字段', '甲!', '乙!'])
})

test('xref · 跨入口重排后用保留的深层代理写入，路径跟随新位置', () => {
  const c = createTrace()
  const items = [{ child: { n: 1 } }, { child: { n: 2 } }]
  const a = c.store({ items }, 'A')
  const b = c.store({ rows: a.items }, 'B')
  const kept = a.items[0].child
  c.tx('反转后修改', () => { b.rows.reverse(); kept.n = 10 })
  assert.equal(c.history.entries[0].patches.at(-1).path, 'A.items.1.child.n')
  assert.equal(b.rows[1].child.n, 10)
  c.undo()
  assert.equal(a.items[0].child, kept)
  assert.equal(kept.n, 1)
  c.redo()
  assert.equal(b.rows[1].child.n, 10)
})

test('xref · 一侧释放不影响另一侧，反复卸载后状态、撤销、订阅归零', async () => {
  const c = createTrace()
  const raw = { count: 0 }
  for (let i = 0; i < 40; i++) {
    let a, b, last
    const offA = effect(() => {
      a = c.store({ raw }, 'A')
      effect(() => { void a.raw.count })
    })
    const offB = effect(() => {
      b = c.store({ raw }, 'B')
      effect(() => { last = b.raw.count })
    })
    c.tx('改 A', () => { a.raw.count++ })
    offA()
    await tick()
    assert.equal(last, raw.count)
    assert.equal(c.history.undoCount, 0)
    c.tx('改 B', () => { b.raw.count++ })
    offB()
    await tick()
    assert.deepEqual(c.getStores(), {})
    assert.equal(c.history.undoCount, 0)
    assert.equal(subscriptions(), 0)
  }
})

test('xref · 嵌套对象跨父数组搬移，路径绕开环和未访问的 getter', () => {
  const c = createTrace()
  const owned = { id: 1, child: { n: 1 } }
  const raw = { get skip() { throw Error('禁止提前求值') }, lanes: [[owned], []] }
  raw.self = raw
  const a = c.store(raw, 'board')
  const b = c.store({ lanes: raw.lanes }, 'other')
  const kept = a.lanes[0][0].child
  c.tx('转列', () => {
    b.lanes[1].push(...b.lanes[0].splice(0, 1))
    kept.n++
  })
  assert.equal(c.history.entries[0].patches.at(-1).path, 'board.lanes.1.0.child.n')
  assert.ok(c.undo())
  assert.equal(a.lanes[0][0].child, kept)
  assert.equal(kept.n, 1)
  assert.ok(c.redo())
  assert.equal(b.lanes[1][0].child.n, 2)
})
