import test from 'node:test'
import assert from 'node:assert/strict'
import { createBoard, createViewState, shareSummary } from '../app/model.js'
import { priorities } from '../app/tickets.js'
import { effect, subscriptions } from '../trace.js'

test('分组排序在全表、筛选和行内修改后都保持同值按编号降序', async () => {
  const board = createBoard()
  const view = createViewState(board, null)
  let visible
  const stop = effect(() => { visible = view.visible })
  try {
    for (const status of ['', '进行中']) {
      view.status = status
      for (const sort of ['priority', 'hours', 'id']) {
        view.sort = sort
        for (const ascending of [true, false]) {
          view.ascending = ascending
          await Promise.resolve()
          const rank = item => sort === 'priority' ? priorities.indexOf(item.priority) : item[sort]
          const expected = board.all.filter(item => !status || item.status === status)
          expected.sort((a, b) => (ascending ? 1 : -1) * (rank(a) - rank(b)) || b.id - a.id)
          assert.equal(visible.length, expected.length)
          assert.ok(visible.every((item, i) => item === expected[i]))
        }
      }
    }

    view.sort = 'hours'
    board.items[1000].hours = 999
    await Promise.resolve()
    assert.equal(visible[0], board.items[1000])
    board.items[1000].status = '已完成'
    await Promise.resolve()
    assert.ok(!visible.includes(board.items[1000]))
    view.status = ''
    view.term = '新标签'
    board.items[997].tags.push('新标签')
    await Promise.resolve()
    assert.deepEqual(visible.map(item => item.id), [997])
  } finally {
    stop()
  }
  assert.equal(subscriptions(), 0)
})

test('改变方向复用两种顺序，只在相关筛选或排序字段变化时重新分组', async () => {
  const board = createBoard(), view = createViewState(board, null)
  view.sort = 'hours'
  let items
  const stop = effect(() => { items = view.visible })
  try {
    const orders = view.orders, matches = view.matches
    assert.equal(items, orders[1])
    view.ascending = true
    board.items[1000].note = '无关字段'
    await Promise.resolve()
    assert.equal(items, orders[0])
    assert.equal(view.orders, orders)
    board.items[1000].hours = 0.5
    await Promise.resolve()
    assert.notEqual(view.orders, orders)
    assert.equal(view.matches, matches)
    assert.equal(items[0].id, 1000)
    view.status = '待处理'
    await Promise.resolve()
    assert.notEqual(view.matches, matches)
    assert.ok(items.every(item => item.status === '待处理'))
    assert.equal(board.all[0].id, 1)
  } finally { stop() }
  assert.equal(subscriptions(), 0)
})

test('顶栏与筛选按钮共用一次工单汇总订阅，更新、换读者和卸载不复制整表依赖', async () => {
  const before = subscriptions()
  const visible = []
  let board, read, stopFirst, single
  const stop = effect(() => {
    board = createBoard()
    read = shareSummary(board)
    stopFirst = effect(() => { visible[0] = read().hours })
    single = subscriptions()
    for (const [i, name] of ['待处理', '进行中', '已完成'].entries())
      effect(() => { visible[i + 1] = read().counts[name] })
  })
  try {
    assert.ok(single >= before + 1000)
    assert.ok(subscriptions() <= single + 3, '三个按钮重复订阅了千行字段')
    const ticket = board.items[1]
    for (const status of ['已完成', '进行中', '待处理']) {
      ticket.status = status
      ticket.hours += 1
      assert.equal(read().hours, board.hours)
      await Promise.resolve()
      assert.deepEqual(visible, [board.hours, ...Object.values(board.counts)])
      assert.ok(subscriptions() <= single + 3)
    }
    stopFirst()
    ticket.status = '进行中'
    await Promise.resolve()
    assert.deepEqual(visible.slice(1), Object.values(board.counts))
  } finally { stop() }
  assert.equal(subscriptions(), before)
})
