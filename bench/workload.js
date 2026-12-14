import { html, mount, selector, store } from '../trace.js'
import { rowWindow } from '../plugins/row-window.js'

const areas = ['排期', '工单', '日历', '合同', '结算', '项目', '库存', '验收']
const tasks = ['核对明细', '校对字段', '调整排序', '补充说明', '确认交付']
const owners = ['林知远', '许宁', '沈嘉言', '陈雨桐']

function generate(_, i) {
  return {
    id: i + 1,
    title: areas[i % areas.length] + ' · ' + tasks[i % tasks.length] + ' ' + (i + 1),
    owner: owners[i % owners.length],
    hours: i % 8 + 1
  }
}

export function generateRows(size) {
  return Array.from({ length: size }, generate)
}

export function create(host, size, virtual = false) {
  const viewport = rowWindow({ virtual })
  let state
  const unmount = mount(host, () => {
    const rows = generateRows(size)
    // A virtual list sorts all IDs. Only items accessed by the window need a proxy.
    const ids = virtual && rows.map(item => item.id)
    state = store({
      rows, current: 1, descending: false,
      get order() { return this.descending ? ids.toReversed() : ids }
    }, 'bench')
    const selected = selector(() => state.current)
    function row(item) {
      const id = item.id
      return html`<tr role="row" data-id=${id} ?data-current=${() => selected(id)}><td role="cell">${id}</td><td role="cell">${() => item.title}</td><td role="cell">${item.owner}</td><td role="cell">${item.hours}</td></tr>`
    }
    return virtual
      ? viewport.rows(() => state.order, id => id, id => row(state.rows[id - 1]))
      : viewport.rows(() => state.rows, item => item.id, row)
  })
  viewport.attach(host)
  return { state, unmount }
}

function reverseWindow(size) {
  return {
    name: '按需挂载 · 倒序 ' + size.toLocaleString('zh-CN') + ' 条', virtual: true, size,
    run(state) { state.descending = true }
  }
}

export const cases = [
  { name: '创建 1,000 行', size: 1000 },
  { name: '创建 10,000 行', size: 10000 },
  {
    name: '每 10 行更新 1 行',
    run({ rows }) {
      for (let i = 0; i < 1000; i += 10) rows[i].title += ' · 已更新'
    },
    verify(row, i) { return row.cells[1].textContent.endsWith(' · 已更新') === (i % 10 === 0) }
  },
  {
    name: '交换第 2 行与第 999 行', moves: 2,
    run({ rows }) {
      const tmp = rows[1]
      rows[1] = rows[998]
      rows[998] = tmp
    },
    index: i => i === 1 ? 998 : i === 998 ? 1 : i
  },
  {
    name: '将选中行从 1 切到 999',
    run(state) { state.current = 999 },
    verify(row, i) { return row.hasAttribute('data-current') === (i === 998) }
  },
  {
    name: '倒序排列 1,000 行', moves: 999,
    run(state) { state.rows = state.rows.toReversed() },
    index: i => 999 - i
  },
  {
    name: '清空 1,000 行', size: 0,
    run(state) { state.rows = [] }
  },
  reverseWindow(1000),
  reverseWindow(100000)
]
