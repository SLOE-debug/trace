// Identical generators and commands in all three runs. No framework imports.
export const groups = {
  list: ['mount1k', 'update', 'swap', 'pairs', 'reverse', 'sort', 'clear', 'unmount'],
  large: ['mount10k', 'select'],
  fanout: ['fanout'],
  deep: ['deep'],
  form: ['input', 'checkbox', 'options']
}

export const fourColumns = group => group === 'four' || group === 'fourLarge'

export function data(group) {
  if (group === 'form') return {
    copies: Array.from({ length: 12 }, (_, i) => i + 1),
    card: { title: '草稿', tags: ['A'], owner: '1' },
    people: Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1), name: '成员' + (i + 1) }))
  }
  if (group === 'fanout' || group === 'deep') {
    const person = { name: '林遥' }, deep = group === 'deep'
    const rows = Array.from({ length: deep ? 100 : 500 }, (_, i) => ({
      id: i + 1, owner: person, tasks: Array.from({ length: deep ? 8 : 2 }, (_, k) => ({
        owner: person, id: k + 1, title: '任务' + (k + 1)
      }))
    }))
    return { rows, person }
  }
  const size = group === 'large' || group === 'fourLarge' ? 10000 : 1000
  const rows = Array.from({ length: size }, (_, i) => ({
    id: i + 1, title: ['核对明细', '补充资料', '确认交付', '调整排序'][i % 4] + ' ' + (i + 1),
    owner: ['林遥', '周晴', '方宁'][i % 3], hours: 1 + (i * 13 % 17)
  }))
  if (fourColumns(group)) for (const r of rows) r.code = 'PB-' + r.id
  return { current: 1, rows }
}

export function apply(op, s, writer) {
  const a = s.rows
  switch (op) {
    case 'select': s.current = s.current === 1 ? 2 : 1; break
    case 'update4':
      for (let i = 0; i < a.length; i += 10) {
        const r = a[i]
        r.code = 'QA-' + r.id
        r.title += '!'
        r.owner = '张悦'
        r.hours++
      }
      break
    case 'update':
      for (let i = 0; i < a.length; i += 10) a[i].title += '!'
      break
    case 'swap': [a[1], a[998]] = [a[998], a[1]]; break
    case 'pairs': s.rows = a.map((_, i) => a[i ^ 1]); break
    case 'reverse': s.rows = a.toReversed(); break
    case 'sort': s.rows = a.toSorted((x, y) => x.hours - y.hours); break
    case 'clear': s.rows = []; break
    case 'fanout': writer.person.name = writer.person.name === '林遥' ? '陈默' : '林遥'; break
    case 'deep':
      for (const card of a) {
        const tasks = card.tasks, owner = card.owner
        const temp = { id: 20, title: '临时', owner }
        tasks.splice(1, 1)
        tasks.splice(2, 0, temp)
        tasks.splice(4, 1, { id: 11, title: '替换', owner })
        tasks.unshift({ id: 12, title: '新增', owner })
        tasks.reverse()
        tasks.sort((x, y) => y.id - x.id)
        const i = tasks.indexOf(temp)
        if (i < 0) throw Error('丢失原始对象')
        tasks.splice(i, 1)
      }
      break
    default: throw Error(op)
  }
}
