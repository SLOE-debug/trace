import { history, redo, tx, undo } from '../trace.js'
import { code, cycle, priorities, statuses } from './tickets.js'

export function createCommands(board, view, announce) {
  let nextId = 1001, isDirty, pending

  function guard(readDirty) {
    isDirty = readDirty
    return () => { if (isDirty === readDirty) isDirty = undefined }
  }

  function leave(work) {
    if (!isDirty?.()) return work()
    pending = work
    view.confirming = true
  }

  function decide(discard) {
    const work = pending
    pending = undefined
    view.confirming = false
    if (discard) work?.()
  }

  function open(id) {
    if (view.current !== id) leave(() => { view.current = id })
  }

  function clearSelection() {
    if (Object.keys(view.marked.ids).length) view.marked.ids = {}
  }

  function filter(patch) {
    clearSelection()
    Object.assign(view, patch)
  }

  function reset() {
    filter({ status: '', urgent: false, query: '', term: '' })
  }

  function sort(field) {
    view.ascending = field === view.sort && !view.ascending
    view.sort = field
  }

  function toggle(id, checked) {
    if (checked) view.marked.ids[id] = true
    else delete view.marked.ids[id]
  }

  function toggleAll(checked) {
    view.marked.ids = checked ? Object.fromEntries(view.visible.map(item => [item.id, true])) : {}
  }

  function advance(id, field) {
    const item = board.items[id]
    const status = field === 'status'
    tx(status ? '切换状态' : '调整优先级', () => {
      item[field] = cycle(status ? statuses : priorities, item[field])
    })
  }

  function complete() {
    const chosen = view.selection.filter(item => item.status !== '已完成')
    tx('批量标记完成', () => {
      for (const item of chosen) item.status = '已完成'
    })
    clearSelection()
    announce(`已将 ${chosen.length} 条工单标记为已完成`)
  }

  function remove() {
    const chosen = view.selection
    const closing = chosen.some(item => item.id === view.current)
    const apply = () => {
      tx('批量删除', () => {
        for (const item of chosen) delete board.items[item.id]
      })
      clearSelection()
      if (closing) view.current = null
      announce(`已删除 ${chosen.length} 条工单，可撤销`)
    }
    if (closing) leave(apply)
    else apply()
  }

  function save(id, values) {
    if (id) {
      tx('更新工单', () => Object.assign(board.items[id], values))
      announce(`已保存 ${code(id)} 的修改`)
    } else {
      const newId = nextId++
      tx('新建工单', () => { board.items[newId] = { id: newId, ...values } })
      reset()
      view.sort = 'id'
      view.ascending = false
      view.current = newId
      announce(`已新建 ${code(newId)}`)
    }
  }

  function travel(back) {
    if (back ? !history.canUndo : !history.canRedo) return
    const apply = () => {
      if (!(back ? undo() : redo())) return
      clearSelection()
      if (view.current && !board.items[view.current]) view.current = null
      announce(back ? '已撤销上一步操作' : '已重做上一步操作')
    }
    const record = back ? history.entries.at(-1) : history.nextRedo
    const removed = record?.patches.some(p =>
      p.path === 'board.items.' + view.current && (back ? p.oldVal : p.newVal) === undefined)
    if (removed) leave(apply)
    else apply()
  }

  function fail() {
    const item = board.items[view.current] ?? board.all.at(-1)
    const expected = Error('测试回滚')
    const before = item && [item.status, item.hours]
    const n = history.undoCount
    try {
      tx('模拟事务失败', () => {
        if (item) {
          item.status = cycle(statuses, item.status)
          item.hours++
        } else board.items[0] = { id: 0 }
        throw expected
      })
    } catch (error) {
      if (error !== expected || n !== history.undoCount ||
          (item ? item.status !== before[0] || item.hours !== before[1] : board.items[0])) throw error
      announce(item ? `已回滚，${code(item.id)} 仍为${item.status}、${item.hours} 小时` : '已回滚，工单列表仍为空')
    }
  }

  return {
    open, guard, decide, filter, reset, sort, toggle, toggleAll, clearSelection,
    advance, complete, remove, save, travel, fail
  }
}
