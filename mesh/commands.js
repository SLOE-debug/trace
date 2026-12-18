// The two temporary rows must both disappear. Real rows keep their identity and rotate.
function rotate(items, first, last) {
  const order = items.map(row => row.id)
  if (order.length) order.push(order.shift())
  const middle = Math.floor(items.length / 2) + 1
  items.unshift(first)
  if (items.length > 1) items.splice(middle, 1, last, items[middle])
  else items.splice(middle, 0, last)
  items.reverse()
  order.push(first.id, last.id)
  items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  if (items.pop().id !== last.id) throw Error('末项有误')
  const at = items.indexOf(first)
  if (at < 0) throw Error('找不到待移除的临时项')
  items.splice(at, 1)
}

export function commands({ boardStore: board, sprintStore: sprint, editorStore: editor, teamStore: team, raw, trace }) {
  const { tx } = trace
  const nextId = list => Math.max(0, ...list.map(item => item.id)) + 1
  const original = card => raw.sprint.queue.find(item => item.id === card.id)
  function focus(card) {
    if (card.id === editor.current.id) return
    const source = original(card)
    tx('切换编辑卡片', () => {
      editor.current = source
      sprint.focus = source
      if (!board.pinned.includes(source)) {
        board.pinned.unshift(source)
        if (board.pinned.length > 2) board.pinned.pop()
      }
    })
  }
  function memberRemove(member, hole) {
    const fallback = team.roster.find(person => person.id !== member.id)
    if (!fallback) return
    tx('移除成员并转交任务', () => {
      for (const row of [...board.cards, ...board.tasks]) {
        if (row.owner.id === member.id) row.owner = fallback
      }
      const i = team.members.indexOf(member)
      if (i < 0) throw Error('成员已移除')
      if (hole) delete team.members[i]
      else team.members.splice(i, 1)
    })
  }
  function move() {
    const card = editor.current
    const cols = board.columns
    const i = cols.findIndex(column => column.cards.includes(card))
    if (i < 0) throw Error('卡片已移除')
    const from = cols[i].cards, to = cols[(i + 1) % cols.length].cards
    tx('跨列搬移', () => to.unshift(...from.splice(from.indexOf(card), 1)))
  }
  function burst() {
    tx('数组变异连击', () => {
      const tasks = editor.current.subtasks
      const task = id => ({ id, title: '临时检查', owner: raw.editor.current.owner, done: false })
      const lane = id => ({ id, name: '临时列', cards: [] })
      rotate(tasks, task(-1), task(-2))
      rotate(board.columns, lane(-1), lane(-2))
    })
  }
  function taskMove(card, task, step) {
    const items = card.subtasks, index = items.indexOf(task)
    if (index < 0 || index + step < 0 || index + step >= items.length) return
    tx('移动子任务', () => items.splice(index + step, 0, ...items.splice(index, 1)))
  }
  function taskRemove(card, task) {
    const rawTask = original(card).subtasks.find(item => item.id === task.id)
    const i = card.subtasks.indexOf(rawTask)
    if (!rawTask || i < 0) return
    tx('删除子任务', () => card.subtasks.splice(i, 1))
  }
  return {
    focus, move, burst, taskMove, taskRemove, memberRemove,
    rename: () => tx('跨面板改名', () => {
      const card = sprint.focus
      card.title = card.title.endsWith(' · 更新') ? card.title.slice(0, -5) : card.title + ' · 更新'
    }),
    renameMember: () => tx('成员改名', () => {
      const member = team.roster[0]
      member.name = member.name.endsWith('星') ? member.name.slice(0, -1) : member.name + '星'
    }),
    addMember: () => tx('新增成员', () => {
      const id = nextId(team.roster)
      team.members.push({ id, name: '成员' + id })
    }),
    sortMembers: () => tx('成员排序', () => team.members.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))),
    top: (column, card) => tx('列内置顶', () => {
      const i = column.cards.indexOf(card)
      if (i > 0) column.cards.unshift(...column.cards.splice(i, 1))
    }),
    reverse: list => tx('反转顺序', () => list.reverse()),
    sort: list => tx('按工时排序', () => list.sort((a, b) => a.hours - b.hours || a.id - b.id)),
    taskAdd: card => tx('新增子任务', () => card.subtasks.push({
      id: nextId(card.subtasks), title: '待确认事项', done: false, owner: original(card).owner
    })),
    removeTag: () => tx('移除中间标签', () => {
      const tags = editor.current.tags
      tags.splice(Math.floor(tags.length / 2), 1)
    })
  }
}
