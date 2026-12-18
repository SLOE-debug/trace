import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effect, history, store, subscriptions, tx } from '../trace.js'
import { sync } from '../plugins/sync.js'

function edit(item, patch) {
  const wait = Promise.withResolvers()
  const promise = sync(item, patch, () => wait.promise)
  return {
    ok(value) { wait.resolve(value); return promise },
    fail() {
      wait.reject(Error('断网'))
      return assert.rejects(promise, /断网/)
    }
  }
}

test('xref · 通过两个入口并发保存同一字段，共用已确认值并保留本地备注', async () => {
  for (const reversed of [false, true]) for (const accepted of [false, true]) {
    const ticket = { title: '初始', memo: '草稿' }
    const a = store({ items: [ticket] }).items[0]
    const b = store({ active: ticket }).active
    const first = edit(a, { title: '第一次' })
    const second = edit(b, { title: '第二次' })
    b.memo = '本地已改'
    const confirm = () => accepted ? first.ok({ title: '第一次已确认' }) : first.fail()
    if (reversed) {
      await second.fail()
      assert.equal(a.title, '第一次')
      await confirm()
    } else {
      await confirm()
      assert.equal(b.title, '第二次')
      await second.fail()
    }
    assert.equal(a.title, accepted ? '第一次已确认' : '初始')
    assert.equal(a.memo, '本地已改')
    assert.equal(subscriptions(), 0)
  }
})

test('等待期间先显示新值，失败只回退本次字段，并删除新增字段', async () => {
  const item = store({ title: '甲', info: { count: 1 }, owner: '许宁' })
  const before = history.undoCount
  const values = []
  const stop = effect(() => values.push([item.title, item.owner, item.status]))
  const change = edit(item, { title: '乙', owner: '张明', status: '处理中' })
  await Promise.resolve()
  assert.deepEqual(values.at(-1), ['乙', '张明', '处理中'])
  tx('本地操作', () => { item.owner = '周一'; item.info.count++ })
  await change.fail()
  assert.deepEqual(values.at(-1), ['甲', '周一', undefined])
  assert.equal('status' in item, false)
  assert.equal(item.info.count, 2)
  assert.equal(history.undoCount, before + 1)
  stop()
  assert.equal(subscriptions(), 0)
})

test('并发的两个请求，无论返回顺序和成败都不会还原过期值', async () => {
  for (const reverse of [false, true]) for (const a of [true, false]) for (const b of [true, false]) {
    const item = store({ title: '甲' })
    const first = edit(item, { title: '乙' })
    const second = edit(item, { title: '丙' })
    const one = () => a ? first.ok({ title: '乙已确认' }) : first.fail()
    const two = () => b ? second.ok({ title: '丙已确认' }) : second.fail()
    assert.equal(item.title, '丙')
    if (reverse) {
      await two()
      assert.equal(item.title, b ? '丙已确认' : '乙')
      await one()
    } else {
      await one()
      assert.equal(item.title, '丙')
      await two()
    }
    assert.equal(item.title, b ? '丙已确认' : a ? '乙已确认' : '甲')
    assert.equal(subscriptions(), 0)
  }
})

test('等待确认时写入相同字段再改回，旧请求失去写入权', async () => {
  for (const ok of [false, true]) {
    const row = store({ a: 1, b: 1 })
    const first = edit(row, { a: 2, b: 2 })
    row.a = 3
    row.a = 2
    if (ok) await first.ok({ a: 99, b: 88, extra: true })
    else await first.fail()
    assert.deepEqual(row, { a: 2, b: ok ? 88 : 1 })
    assert.equal(subscriptions(), 0)
  }
})

test('同步异常和卸载时恢复状态、取消请求并释放字段订阅', async () => {
  const row = store({ n: 0 })
  await assert.rejects(sync(row, { n: 1 }, () => { throw Error('拒绝') }), /拒绝/)
  assert.equal(row.n, 0)
  let pending, signal
  const stop = effect(() => {
    pending = sync(row, { n: 2 }, (_, s) => {
      signal = s
      return new Promise((resolve, reject) => s.addEventListener('abort', () => reject(s.reason)))
    })
  })
  assert.equal(row.n, 2)
  stop()
  assert.equal(row.n, 0)
  assert.ok(signal.aborted)
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(subscriptions(), 0)
})

test('同值请求互相覆盖时，另一对象的请求仍独立', async () => {
  const a = store({ n: 1 }), b = store({ n: 1 })
  const first = edit(a, { n: 2 })
  const other = edit(b, { n: 2 })
  const second = edit(a, { n: 2 })
  await first.fail()
  await other.ok({ n: 5 })
  await second.fail()
  assert.equal(a.n, 1)
  assert.equal(b.n, 5)
  assert.equal(subscriptions(), 0)
})

test('三次重叠提交的全部 48 种确认顺序和成败组合以最新成功值为准', async () => {
  const orders = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
  for (const order of orders) for (let bits = 0; bits < 8; bits++) {
    const item = store({ n: 0 })
    const requests = [1, 2, 3].map(n => edit(item, { n }))
    const layers = [1, 2, 3]
    for (const i of order) {
      if (bits & (1 << i)) {
        layers[i] *= 10
        await requests[i].ok({ n: layers[i] })
      } else {
        layers[i] = 0
        await requests[i].fail()
      }
      assert.equal(item.n, layers.findLast(Boolean) || 0)
    }
    assert.equal(subscriptions(), 0)
  }
})

test('忽略取消信号的接口也能立即卸载，旧作用域不会清掉另一请求', async () => {
  const row = store({ n: 0 })
  let first, runs = 0
  const late = Promise.withResolvers()
  const dispose = effect(() => {
    runs++
    first = sync(row, { n: 1 }, () => late.promise)
  })
  const second = edit(row, { n: 2 })
  await Promise.resolve()
  assert.equal(runs, 1)
  dispose()
  await assert.rejects(first, { name: 'AbortError' })
  assert.equal(row.n, 2)
  late.resolve({ n: 99 })
  await second.fail()
  assert.equal(row.n, 0)
  assert.equal(subscriptions(), 0)
})

test('用户在等待期间改动嵌套字段，失败与旧确认都不能覆盖修改', async () => {
  const item = store({ details: { tags: [] }, count: 1 })
  const request = edit(item, { details: { tags: ['紧急'] }, count: 2 })
  item.details.tags.push('本地')
  await request.fail()
  assert.deepEqual(item, { details: { tags: ['紧急', '本地'] }, count: 1 })
  const next = edit(item, { details: { tags: [] } })
  item.details.tags.push('确认前修改')
  await next.ok({ details: { tags: ['过期'] } })
  assert.deepEqual(item.details.tags, ['确认前修改'])
  assert.equal(subscriptions(), 0)
})

test('多字段中有只读计算属性时，前面的修改也能回滚', async () => {
  const item = store({ a: 1, get b() { return this.a + 1 } })
  await assert.rejects(sync(item, { a: 2, b: 99 }, () => {}), TypeError)
  assert.equal(item.a, 1)
  assert.equal(item.b, 2)
  assert.equal(subscriptions(), 0)
})

test('外部信号可在发送前或发送后取消，晚到结果无权回写', async () => {
  const item = store({ n: 1 })
  const first = new AbortController()
  const delayed = Promise.withResolvers()
  const pending = sync(item, { n: 2 }, () => delayed.promise, { signal: first.signal })
  assert.equal(item.n, 2)
  first.abort()
  assert.equal(item.n, 1)
  await assert.rejects(pending, { name: 'AbortError' })
  delayed.resolve({ n: 999 })
  let called = false
  await assert.rejects(sync(item, { n: 3 }, () => { called = true }, { signal: first.signal }), { name: 'AbortError' })
  assert.equal(called, false)
  assert.equal(item.n, 1)
  assert.equal(subscriptions(), 0)
})

test('同一轮里改走再改回、马上发起下一次提交，不得丢掉本地决定', async () => {
  const row = store({ n: 1 })
  const older = edit(row, { n: 2 })
  row.n = 3
  row.n = 2
  const newer = edit(row, { n: 4 })
  await newer.fail()
  await older.fail()
  assert.equal(row.n, 2)
  assert.equal(subscriptions(), 0)
})

test('同一轮里编辑了嵌套值就立刻取消，只有未继续编辑的字段回退', async () => {
  const row = store({ note: { text: '原稿' }, n: 1 })
  const controller = new AbortController()
  const pending = sync(row, { note: { text: '准备提交' }, n: 2 },
    () => new Promise(() => {}), { signal: controller.signal })
  row.note.text = '继续编辑'
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.deepEqual(row, { note: { text: '继续编辑' }, n: 1 })
  assert.equal(subscriptions(), 0)
})
