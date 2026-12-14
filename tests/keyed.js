import { each, html, mount, store, subscriptions } from '../trace.js'

function check(ok, message) {
  if (!ok) throw Error(message)
}

// Independent quadratic reference for small permutations.
function minimumMoves(old, order) {
  const positions = order.map(id => old.indexOf(id)).filter(i => i >= 0)
  const best = positions.map(() => 1)
  for (let i = 1; i < positions.length; i++) {
    for (let j = 0; j < i; j++) {
      if (positions[j] < positions[i]) best[i] = Math.max(best[i], best[j] + 1)
    }
  }
  return positions.length - Math.max(0, ...best)
}

export async function checkKeyed(report) {
  const host = document.createElement('div')
  const baseline = subscriptions()
  let state, built = 0, clicked = 0
  const staticRow = x => html`<button @click=${() => clicked++} data-id=${x}
    .title=${'工单 ' + x} ?disabled=${false}>${x}</button>`
  const plain = mount(host, () => staticRow(22))
  const button = host.firstElementChild
  check(subscriptions() === baseline && button.title === '工单 22', '静态值不应产生订阅')
  button.click()
  plain()
  button.click()
  check(clicked === 1, '静态节点的事件未解绑')
  report('静态文本、属性零订阅，静态节点事件随作用域释放')

  const rows = Array.from({ length: 32 }, (_, id) => ({ id }))
  const stop = mount(host, () => {
    state = store({ rows, ids: rows.slice(0, 20).map(r => r.id) }, 'moves')
    return each(() => state.ids.map(i => state.rows[i]), item => item.id, item => {
      check(item === state.rows[item.id], '列表项应直接透传原对象')
      built++
      return staticRow(item.id)
    })
  })

  let moves = 0
  const count = records => {
    for (const record of records) moves += record.addedNodes.length
  }
  const observer = new MutationObserver(count)
  observer.observe(host, { childList: true })
  let previous = rows.slice(0, 20).map(x => x.id)
  const rendered = () => Array.from(host.children)
  async function reorder(ids) {
    const old = new Map(rendered().map(el => [Number(el.dataset.id), el]))
    const inserted = ids.filter(id => !old.has(id)).length
    moves = 0
    const before = built
    state.ids = ids
    await Promise.resolve()
    count(observer.takeRecords())
    const visible = rendered()
    check(visible.length === ids.length, '重排后行数错误')
    check(built === before + inserted, '重排行发生多余创建')
    check(moves === minimumMoves(previous, ids) + inserted, '节点移动次数超过理论最小值')
    ids.forEach((id, i) => {
      check(+visible[i].dataset.id === id, '重排顺序错误')
      if (old.has(id)) check(old.get(id) === visible[i], '已有节点被替换')
    })
    previous = ids
  }

  try {
    await reorder([...previous.slice(1), previous[0]])
    check(moves === 1, '首行移到末尾应仅移动一次')
    await reorder(previous.toReversed())
    check(moves === 19, '整表倒序移动次数错误')
    let seed = 7
    const random = n => (seed = (seed * 16807) % 2147483647) % n
    for (let round = 0; round < 100; round++) {
      const ids = rows.map(x => x.id)
      for (let j = ids.length - 1; j; j--) {
        const i = random(j + 1)
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
      }
      await reorder(ids.slice(0, random(33)))
    }
    report('100 轮增删和重排均保留原节点，并达到最少移动次数')
    const last = host.firstElementChild
    await reorder([])
    last?.click()
    check(clicked === 1, '移除节点的事件未解绑')
  } finally {
    observer.disconnect()
    stop()
  }
  check(subscriptions() === baseline, '列表卸载未恢复订阅数')
}
