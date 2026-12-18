import { apply, data } from './workload.js'

function check(value, where) {
  if (!value) throw Error('对照页面校验失败 · ' + where)
}
export function verify(op, group, root, model, originals) {
  if (op === 'unmount' || op === 'clear') {
    check(!root.childElementCount, op)
    return 0
  }
  const live = root.children
  if (group === 'form') {
    check(live.length === 12, '镜像数')
    check(model.card.tags.join() === (op === 'checkbox' ? 'A,B' : 'A'), '多选数组')
    check(model.card.owner === (op === 'options' ? '3' : '1'), '选中成员')
    const people = data(group).people
    if (op === 'options') { people.push({ id: '9', name: '新增成员' }); people.reverse() }
    for (const row of live) {
      const [a, b, c, select] = row.children
      check(a.value === (op === 'input' ? '输入内容24' : '草稿') && a.value === model.card.title, '文本')
      check(b.checked && c.checked === (op === 'checkbox'), '复选框')
      check(select.value === (op === 'options' ? '3' : '1'), '选中值')
      check(select.options.length === (op === 'options' ? 9 : 8), '选项数量')
      for (const [i, item] of people.entries()) {
        check(select.options[i].value === item.id && select.options[i].text === item.name, '选项顺序')
      }
    }
    return live.length
  }
  const expected = data(group)
  if (!op.startsWith('mount')) apply(op, expected, expected)
  check(live.length === expected.rows.length, '行数')
  for (let i = 0; i < live.length; i++) {
    const r = expected.rows[i], row = live[i], spans = row.children
    check(+row.dataset.id === r.id, '顺序')
    if (originals) check(originals[r.id - 1] === row, '已有行被重建')
    if (r.tasks) {
      check(spans[0].textContent === r.owner.name && spans.length === r.tasks.length + 1, '成员或子任务数')
      r.tasks.forEach((t, k) => {
        const el = spans[k + 1]
        check(+el.dataset.task === t.id && el.textContent === t.title + ' ' + t.owner.name, '子任务引用')
      })
    } else {
      check(row.hasAttribute('data-current') === (expected.current === r.id), '选中')
      check(spans.length === 4 && spans[0].textContent === String(r.code ?? r.id) && spans[1].textContent === r.title &&
        spans[2].textContent === r.owner && +spans[3].textContent === r.hours, '单元格')
    }
  }
  return live.length
}
