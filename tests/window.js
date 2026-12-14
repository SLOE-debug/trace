import { subscriptions } from '../trace.js'
import { create } from '../bench/workload.js'

function check(value, message) {
  if (!value) throw Error(message)
}

async function settle() {
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
}

async function jump(port, top) {
  port.scrollTop = top
  await settle()
}

async function verify(port, virtual) {
  const baseline = subscriptions()
  const size = virtual ? 100000 : 1000
  const host = port.querySelector('tbody')
  const { state, unmount } = create(host, size, virtual)
  const live = () => Array.from(host.querySelectorAll('[aria-rowindex]'))
  try {
    await settle()
    const count = subscriptions()
    const first = host.firstElementChild
    const initial = live().length
    check(initial > 5 && initial < 24 && host.childElementCount === (virtual ? initial : size), '实际挂载行数错误')
    check(host.parentElement.ariaRowCount === String(size + 1), '无障碍行数缺少表头或数据行')
    check(port.scrollHeight === size * 48 + 36, '滚动高度不等于全部行高之和')

    await jump(port, 48)
    check(first.isConnected, '小幅滚动重建了公共行')
    await jump(port, port.scrollHeight)
    check(+live().at(-1).dataset.id === size, '不能滚到末行')
    check(virtual === !first.isConnected, '全量和按需挂载混淆')
    state.rows[0].title = '屏外更新'
    state.current = 1
    if (virtual) state.descending = true
    else state.rows = state.rows.toReversed()
    await settle()
    const last = live().at(-1)
    check(last.dataset.id === '1' && last.ariaRowIndex === String(size + 1), '末端倒序位置错误')
    check(last.cells[1].textContent === '屏外更新' && last.hasAttribute('data-current'), '屏外状态丢失')
    if (!virtual) check(last === first, '全量倒序替换了行节点')

    port.style.height = '384px'
    await settle()
    check(live().length > initial, '扩大视口没有补行')
    port.style.height = '240px'
    for (const n of [0, .2, .4, .8, 1, 0]) {
      await jump(port, n * port.scrollHeight)
      const rows = live()
      const top = port.getBoundingClientRect().top
      check(rows[0].getBoundingClientRect().top <= top + 37 &&
        rows.at(-1).getBoundingClientRect().bottom >= top + 239, '跳转滚动出现空白')
      check(rows.every(row => +row.dataset.id === size + 2 - +row.ariaRowIndex), '滚动后行号与数据不符')
    }
    check(count === subscriptions(), '循环滚动出现订阅累积')
    state.current = size
    if (virtual) state.descending = false
  } finally { unmount() }
  port.dispatchEvent(new Event('scroll'))
  await settle()
  check(!host.hasChildNodes() && !host.hasAttribute('data-window') && !host.style.paddingBlock &&
    subscriptions() === baseline, '排队更新在卸载后仍写入窗口或泄漏订阅')
}

export async function checkWindow(report) {
  const port = document.createElement('section')
  port.className = 'probe port'
  port.innerHTML = '<table class="row-grid"><thead><tr><th>编号</th></tr></thead><tbody></tbody></table>'
  document.body.append(port)
  try {
    await verify(port, false)
    report('完整挂载 1,000 行，滚动、倒序和屏外编辑保留原节点')
    await verify(port, true)
    report('10 万条按需挂载，首尾跳转、缩放、屏外修改、行号和卸载检查通过')
  } finally { port.remove() }
}
