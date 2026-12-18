import test from 'node:test'
import assert from 'node:assert/strict'
import { effect, subscriptions } from '../trace.js'
import { createMesh, labels } from '../mesh/model.js'
import { commands } from '../mesh/commands.js'

// Avoid JSON.stringify on the live store. The oracle must not consult its getters.
function state(raw) {
  const { board, editor, sprint } = raw
  const people = board.team.members.filter(Boolean)
  const cards = board.columns.flatMap(c => c.cards)
  const tasks = cards.flatMap(c => c.subtasks)
  assert.equal(people.length, new Set(people).size)
  assert.equal(cards.length, new Set(cards).size)
  assert.equal(cards.length, sprint.queue.length)
  assert.ok(cards.every(card => sprint.queue.includes(card) && card.id > 0))
  assert.ok(tasks.every(task => task.id > 0))
  assert.equal(board.team.members, editor.members)
  assert.equal(editor.members, sprint.members)
  assert.equal(editor.current, sprint.focus)
  assert.ok(board.pinned.includes(editor.current))
  assert.ok(board.pinned.every(c => cards.includes(c)))
  for (const item of [...cards, ...tasks]) assert.ok(people.includes(item.owner))
  return {
    current: editor.current.id, pinned: board.pinned.map(c => c.id),
    lanes: board.columns.map(c => [c.id, c.cards.map(row => row.id)]),
    people: board.team.members.map(m => [m.id, m.name]),
    tasks: tasks.map(t => [t.id, t.title, t.owner.id, t.done]),
    rows: cards.map(c => [c.id, c.title, c.owner.id, c.hours, ...c.tags]),
    hours: cards.reduce((sum, c) => sum + c.hours, 0),
    counts: labels.map(tag => cards.filter(c => c.tags.includes(tag)).length),
    done: tasks.filter(t => t.done).length
  }
}

test('联动沙盘 · 混合编辑、整栈撤销、重做和异常恢复同时核对原始对象身份', async () => {
  const initial = subscriptions()
  let ctx, view
  const stop = effect(() => {
    ctx = createMesh()
    const board = ctx.boardStore
    effect(() => {
      view = { hours: board.hours, done: board.done, counts: board.counts,
        focus: ctx.sprintStore.focus.title, mirror: ctx.editorStore.current.title }
    })
  })
  const { trace, raw, editorStore, teamStore, sprintStore } = ctx
  const a = commands(ctx)
  trace.history.limit = 500
  const identities = new Map(raw.sprint.queue.map(card => [card.id, card]))
  async function verify() {
    await Promise.resolve()
    const current = state(raw)
    assert.deepEqual(view, { hours: current.hours, done: current.done, counts: current.counts,
      focus: raw.editor.current.title, mirror: raw.editor.current.title })
    for (const card of raw.sprint.queue) assert.equal(card, identities.get(card.id))
    return current
  }
  try {
    const frames = [await verify()]
    for (let i = 0; i < 18; i++) {
      const steps = [
        () => a.focus(sprintStore.queue[(i + 1) % 6]), a.rename, a.renameMember, a.move, a.burst,
        () => a.reverse(editorStore.current.subtasks), a.addMember, a.sortMembers,
        () => a.memberRemove(teamStore.roster[0], i % 2 === 0),
        () => trace.tx('深层编辑', () => {
          const card = editorStore.current
          card.hours += 1
          card.tags.splice(0, 1, labels[i % 4])
          card.subtasks[0].done = !card.subtasks[0].done
        })
      ]
      for (const action of steps) {
        const n = trace.history.undoCount
        action()
        const current = await verify()
        if (n < trace.history.undoCount) frames.push(current)
      }
    }
    assert.throws(() => trace.tx('撤回整批编辑', () => {
      a.rename(); a.move(); a.burst(); a.memberRemove(teamStore.roster[0], true)
      throw Error('批处理失败')
    }), /批处理失败/)
    assert.deepEqual(await verify(), frames.at(-1))
    for (const frame of frames.slice(0, -1).reverse()) {
      assert.ok(trace.undo())
      assert.deepEqual(await verify(), frame)
    }
    assert.equal(trace.undo(), false)
    for (const frame of frames.slice(1)) {
      assert.ok(trace.redo())
      assert.deepEqual(await verify(), frame)
    }
    assert.equal(trace.redo(), false)
  } finally {
    stop()
  }
  assert.equal(subscriptions(), initial)
  assert.deepEqual(trace.getStores(), {})
  assert.equal(trace.history.undoCount + trace.history.redoCount, 0)
})
