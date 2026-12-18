import { isEditing } from '../plugins/bind.js'
import { labels, priorities } from './model.js'

// Read raw records directly. Do not use the UI's cached getters as their own oracle.
export function verify(root, { raw, boardStore, sprintStore, editorStore }) {
  const { board, sprint, editor } = raw
  const members = board.team.members.filter(Boolean)
  const cards = board.columns.flatMap(lane => lane.cards)
  const tasks = cards.flatMap(card => card.subtasks)
  let pending = false, checks = 0

  function same(actual, expected, where) {
    checks++
    if (!Object.is(actual, expected)) {
      throw Error(`${where} 应为「${expected}」，实际为「${actual}」`)
    }
  }
  function element(host, selector, where) {
    const el = host.querySelector(selector)
    if (!el) throw Error(where + ' 缺少对应控件')
    return el
  }
  function text(host, selector, value, where) {
    same(element(host, selector, where).textContent, String(value), where)
  }
  function input(host, selector, value, where) {
    const el = element(host, selector, where)
    if (isEditing(el)) { pending = true; return }
    const actual = el.isContentEditable ? el.textContent : el.value
    same(actual, String(value ?? ''), where)
  }
  function list(host, selector, items, where, inspect) {
    const elements = host.querySelectorAll(selector)
    same(elements.length, items.length, where + ' 数量')
    items.forEach((item, i) => inspect(elements[i], item, i))
  }
  function owner(host, person, where) {
    const el = element(host, 'select[data-field="owner"]', where)
    same(members.includes(person), true, where + ' 成员引用')
    same(el.value, String(person.id), where + ' 负责人')
    list(el, 'option', members, where + ' 成员选项', (option, member, i) => {
      same(option.value, String(member.id), where + ' 选项 ' + (i + 1))
      same(option.textContent, member.name, where + ' 选项名称 ' + (i + 1))
      same(option.selected, member === person, where + ' 选中项 ' + (i + 1))
    })
  }

  const current = editor.current
  same(current === sprint.focus && cards.includes(current) && board.pinned.includes(current), true, '当前卡片引用')
  same(sprint.members === board.team.members && editor.members === sprint.members, true, '共享成员列表')
  same(new Set(cards).size, cards.length, '跨列重复卡片')
  same(sprint.queue.length, cards.length, '排期队列')
  same(new Set(sprint.queue).size, cards.length, '排期重复卡片')
  same(editorStore.current.title, current.title, '编辑器数据')
  same(sprintStore.focus.title, current.title, '排期数据')
  same(boardStore.cards.length, cards.length, '看板数据')
  list(root, '[data-member]', members, '成员池', (el, person) => {
    same(el.dataset.member, String(person.id), '成员顺序')
    input(el, 'input', person.name, '成员 ' + person.id)
  })
  list(root, '[data-pin]', board.pinned, '置顶收藏', (el, card) => {
    same(cards.includes(card), true, '置顶引用')
    same(el.dataset.pin, String(card.id), '置顶顺序')
    input(el, 'input', card.title, '置顶标题 PB-' + card.id)
    text(el, 'span', card.owner.name, '置顶负责人 PB-' + card.id)
  })
  list(root, '[data-queue]', sprint.queue, '排期队列', (el, card) => {
    same(cards.includes(card), true, '排期引用')
    same(el.dataset.queue, String(card.id), '排期顺序')
    same(el.getAttribute('aria-pressed'), String(card === current), '排期选择')
    text(el, 'span', card.title, '排期标题 PB-' + card.id)
    text(el, 'small:last-child', card.owner.name, '排期负责人 PB-' + card.id)
  })
  list(root, '[data-lane]', board.columns, '看板列', (lane, column) => {
    same(lane.dataset.lane, String(column.id), '列顺序')
    text(lane, 'h2', column.name, '列标题')
    text(lane, '.lane-heading span', column.cards.length, column.name + ' 数量')
    list(lane, '[data-card]', column.cards, column.name, (el, card) => {
      const name = '看板 PB-' + card.id
      same(el.dataset.card, String(card.id), name + ' 顺序')
      same(el.hasAttribute('data-current'), card === current, name + ' 选中状态')
      same(members.includes(card.owner), true, name + ' 成员引用')
      text(el, '.person', card.owner.name, name + ' 负责人')
      input(el, '.inline-title', card.title, name + ' 标题')
      text(el, '.priority', card.priority + '优先级', name + ' 优先级')
      text(el, '.tag-names', card.tags.join(' · ') || '无标签', name + ' 标签')
      text(el, '[data-hours]', (card.hours ?? 0) + ' h', name + ' 工时')
      text(el, '[data-done-count]', card.subtasks.filter(t => t.done).length + ' / ' + card.subtasks.length, name + ' 进度')
      list(el, '[data-task]', card.subtasks, name + ' 子任务', (li, task, i) => {
        const at = name + ' 子任务 ' + (i + 1)
        same(li.dataset.task, String(task.id), at + ' 顺序')
        input(li, 'input[type="text"]', task.title, at + ' 标题')
        same(li.querySelector('input').checked, task.done, at + ' 完成状态')
        same(li.hasAttribute('data-done'), task.done, at + ' 完成样式')
        owner(li, task.owner, at)
      })
    })
  })

  const form = element(root, '#editor', '编辑面板')
  text(form, '.line > small', 'PB-' + current.id, '编辑卡片编号')
  for (const [key, label] of Object.entries({ title: '标题', hours: '工时', note: '备注', progress: '滑块' })) {
    input(form, `[data-field="${key}"]`, current[key], '编辑面板 ' + label)
  }
  input(root, '#timeline [contenteditable]', current.title, '排期镜像 标题')
  text(root, '#timeline .field-label small', current.owner.name, '排期镜像 负责人')
  text(root, '#timeline [data-focus-note]', current.note || '暂无备注', '排期镜像 备注')
  text(form, '[data-summary]', current.progress + '%', '执行进度')
  owner(form, current.owner, '编辑面板')
  same(form.querySelector('[data-field="review"]').checked, current.review, '编辑面板 复核')
  list(form, '[name="priority"]', priorities, '优先级', (el, p) => {
    same(el.value, p, '优先级选项')
    same(el.checked, p === current.priority, '优先级 ' + p)
  })
  for (const [selector, prop] of [['[name="tags"]', 'checked'], ['[multiple] option', 'selected']]) {
    list(form, selector, labels, '标签', (el, tag) => {
      same(el.value, tag, '标签选项')
      same(el[prop], current.tags.includes(tag), '标签 ' + tag + (prop === 'checked' ? ' 复选框' : ' 多选列表'))
    })
  }
  const done = tasks.filter(t => t.done).length
  const total = cards.reduce((n, card) => n + (card.hours ?? 0), 0)
  text(root, '[data-total="hours"]', total + ' h', '汇总工时')
  text(root, '[data-total="tasks"]', done + ' / ' + tasks.length, '完成子任务')
  text(root, '[data-total="rate"]', (tasks.length ? Math.round(100 * done / tasks.length) : 0) + '%', '完成率')
  list(root, '[data-load]', members, '工时分组', (el, person) => {
    const hours = cards.reduce((n, card) => n + (card.owner === person ? card.hours ?? 0 : 0), 0)
    same(el.dataset.load, String(person.id), '工时分组顺序')
    text(el, 'span', person.name, '工时分组姓名')
    text(el, 'b', hours + ' h', person.name + ' 工时')
  })
  list(root, '[data-tag]', labels, '标签分布', (el, label) => {
    same(el.dataset.tag, label, '标签顺序')
    text(el, 'b', cards.filter(c => c.tags.includes(label)).length, label + ' 数量')
  })
  return { pending, checks }
}
