import test from 'node:test'
import assert from 'node:assert/strict'
import { history } from '../trace.js'
import { createBoard, createViewState } from '../app/model.js'
import { createCommands } from '../app/commands.js'
import { createDraft } from '../app/draft.js'
import { blankTicket } from '../app/tickets.js'

function setup() {
  const board = createBoard(), view = createViewState(board, 1000)
  const actions = createCommands(board, view, () => {})
  const form = createDraft(board.items[1000])
  actions.guard(() => form.draft.dirty)
  return { board, view, form, actions }
}

test('切换和关闭详情时，取消放弃会保留草稿', () => {
  const { view, form, actions } = setup()
  form.edit('title', '只改草稿')
  actions.open(999)
  assert.ok(view.confirming)
  assert.equal(view.current, 1000)
  actions.decide(false)
  assert.equal(form.read('title'), '只改草稿')
  assert.ok(!view.confirming)
  actions.open(null)
  assert.equal(view.current, 1000)
  actions.decide(true)
  assert.equal(view.current, null)
})

test('批量删除包含草稿的工单前必须确认，撤回确认不入历史', () => {
  const { board, view, form, actions } = setup()
  const n = history.undoCount
  form.edit('hours', '8')
  actions.toggle(1000, true)
  actions.toggle(999, true)
  actions.remove()
  assert.equal(board.total, 1000)
  actions.decide(false)
  assert.equal(history.undoCount, n)
  assert.equal(view.selection.length, 2)
  actions.remove()
  actions.decide(true)
  assert.equal(board.total, 998)
  assert.equal(history.undoCount, n + 1)
  actions.travel(true)
  assert.equal(board.total, 1000)
  assert.equal(board.items[1000].hours, 6)
})

test('撤销新建或重做删除时，也会保护当前未保存的编辑', () => {
  const { board, view, actions } = setup()
  const { id, ...ticket } = blankTicket()
  actions.save(id, { ...ticket, title: '新工单' })
  const form = createDraft(board.items[view.current])
  actions.guard(() => form.draft.dirty)
  form.edit('note', '不应丢失')
  actions.travel(true)
  assert.ok(view.confirming && board.items[1001])
  actions.decide(false)
  assert.equal(form.read('note'), '不应丢失')
  actions.travel(true)
  actions.decide(true)
  assert.equal(board.total, 1000)
  assert.equal(view.current, null)
  actions.travel(false)
  assert.equal(board.total, 1001)
  actions.toggle(999, true)
  actions.remove()
  actions.travel(true)
  view.current = 999
  actions.travel(false)
  assert.ok(view.confirming && board.items[999])
  actions.decide(false)
  assert.ok(board.items[999] && history.canRedo)
})
