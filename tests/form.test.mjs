import test from 'node:test'
import assert from 'node:assert/strict'
import { effect, history, store, subscriptions } from '../trace.js'
import { form } from '../plugins/form.js'
import { createDraft } from '../app/draft.js'
import { blankTicket } from '../app/tickets.js'

test('通用草稿只保留被编辑字段，支持跨字段校验与重置', async () => {
  const user = store({ start: 10, end: 20, note: null })
  const values = []
  let api, mounts = 0
  const stop = effect(() => {
    mounts++
    api = form(user, {
      fields: ['start', 'end'],
      rules: { end: (value, read) => +value < +read('start') ? '结束太早' : '' }
    })
    effect(() => { values.push([api.draft.dirty, api.draft.valid, api.read('start')]) })
  })
  const { draft, read, edit, reset, changes } = api
  edit('end', '5')
  await Promise.resolve()
  assert.equal(draft.errors.end, '结束太早')
  user.start = 2
  user.end = 15
  await Promise.resolve()
  assert.equal(mounts, 1)
  assert.equal(user.end, 15)
  assert.equal(read('end'), '5')
  assert.deepEqual(changes(), { end: '5' })
  assert.deepEqual(changes(true), { start: '2', end: '5' })
  user.end = 5
  await Promise.resolve()
  assert.equal(draft.dirty, false)
  reset()
  user.end = 99
  await Promise.resolve()
  assert.equal(read('end'), '99')
  assert.equal(history.undoCount, 0)
  assert.deepEqual(values.slice(0, 4), [
    [false, true, '10'], [true, false, '10'], [true, true, '2'], [false, true, '2']
  ])
  stop()
  assert.equal(subscriptions(), 0)
})

test('工单格式化、校验、去重、数字转换保留在应用层', () => {
  const item = store(blankTicket())
  const { draft, changes, read, edit } = createDraft(item)
  edit('title', '   ')
  edit('hours', '1.1')
  assert.ok(draft.errors.title && draft.errors.hours)
  edit('title', '  新工单  ')
  edit('hours', '0.5')
  edit('tags', 'A， B , A 、  ,C')
  assert.ok(draft.valid)
  const result = changes()
  assert.equal(result.title, '新工单')
  assert.equal(result.hours, 0.5)
  assert.deepEqual(result.tags, ['A', 'B', 'C'])
  assert.equal(read('status'), result.status)
  assert.ok(!('id' in result))
  assert.equal(subscriptions(), 0)
})
