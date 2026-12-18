import { createTrace, each, html, mount, subscriptions } from '../trace.js'
import { cards, seed, operations, slot, shape, observeList } from './array-cases.js'

function check(ok, detail) {
  if (!ok) throw Error('共享列表 · ' + detail)
}

async function filtered() {
  const c = createTrace(), host = document.createElement('div')
  const input = [{ id: 1, name: '甲', hours: 3 }, , { id: 3, name: '丙', hours: 1 }]
  let b
  const off = mount(host, () => {
    const a = c.store({
      input,
      get visible() { return this.input.filter(row => row.hours >= 2) },
      get total() { return this.visible.reduce((sum, row) => sum + row.hours, 0) }
    }, '筛选')
    b = c.store({ input }, '编辑')
    return html`<output>${() => a.total}</output><i>${() => a.input.map(row => row.name).join('|')}</i>
      <div>${each(() => a.visible, row => row.id, row => html`<b>${() => row.name}</b>`)}</div>`
  })
  try {
    const first = host.querySelector('b')
    const expect = async (names, visible, total) => {
      await Promise.resolve()
      check(host.querySelector('i').textContent === names && host.querySelector('div').textContent === visible &&
        host.querySelector('output').textContent === String(total), '筛选、映射、汇总及列表结果不同步')
      check([...host.querySelectorAll('b')].includes(first), '筛选结果中保留的行被重建')
    }
    await expect('甲||丙', '甲', 3)
    c.tx('补上空位', () => {
      b.input[1] = { id: 2, name: '乙', hours: 5 }
      b.input[2].hours = 4
      b.input.reverse()
    })
    await expect('丙|乙|甲', '丙乙甲', 12)
    c.undo()
    await expect('甲||丙', '甲', 3)
    c.redo()
    b.input[1].hours = 1
    b.input[0].name = '丁'
    await expect('丁|乙|甲', '丁甲', 7)
    delete b.input[0]
    await expect('|乙|甲', '甲', 3)
  } finally { off() }
}

export async function checkShared(report) {
  const base = subscriptions()
  await filtered()
  check(subscriptions() === base, '筛选列表卸载残留订阅')
  report('共享稀疏数组的筛选、映射、工时与列表在反转、撤销和跨入口编辑后保持一致')
  for (const [name, change] of operations) {
    const c = createTrace('联动')
    const items = cards(), expected = cards()
    const list = seed(items), native = seed(expected)
    const a = document.createElement('div'), b = document.createElement('div')
    let left, right, clicks = 0
    const draw = s => html`<output>${() => s.digest}</output><section>
      ${each(() => s.items, (_, i) => i, item => html`<button @click=${() => clicks++}>${() => slot(item)}</button>`)}
    </section><strong>${() => s.total}</strong>`
    const offA = mount(a, () => draw(left = c.store(observeList(list, items[0]), '看板')))
    const offB = mount(b, () => draw(right = c.store(observeList(left.items, items[0]), '镜像')))
    const before = shape(native)
    const compare = async (phase, target) => {
      await Promise.resolve()
      for (const host of [a, b]) {
        const direction = name + ' ' + phase + (host === b ? ' 镜像' : ' 看板')
        check(host.querySelector('output').textContent === target, direction + ' 摘要')
        const rows = [...host.querySelectorAll('button')]
        const fields = target.split(':')[1]
        const ids = !fields ? [] : fields.split('|').map(t => t === '空位' ? '空值' : t)
        check(rows.length === ids.length && rows.every((el, i) => el.textContent === ids[i]), direction + ' 顺序')
        const sum = ids.reduce((n, value) => n + (parseInt(value) || 0), 0)
        check(+host.querySelector('strong').textContent === sum, direction + ' 计算工时')
      }
    }
    try {
      change(native, expected)
      c.tx(name, () => change(left.items, items))
      await compare('执行', shape(native))
      c.undo()
      await compare('撤销', before)
      c.redo()
      await compare('重做', shape(native))
      c.undo()
      await compare('复原', before)
      try {
        c.tx('异常', () => { change(right.items, items); throw Error('撤回') })
      } catch (error) { if (error.message !== '撤回') throw error }
      await compare('回滚', before)
      right.items[0].title = '联动'
      await compare('深层编辑', before.replace('工单3', '联动'))
      const old = a.querySelector('button')
      old.click()
      check(clicks === 1, name + ' 事件重复')
      offA()
      old.click()
      check(clicks === 1, name + ' 旧行仍响应')
      right.items[0].title = '独立显示'
      await Promise.resolve()
      check(b.querySelector('button').textContent === '3/独立显示', name + ' 剩余面板被误删')
    } finally { offA(); offB() }
    check(!a.childNodes.length && !b.childNodes.length && subscriptions() === base, name + ' 卸载残留')
    check(!Object.keys(c.getStores()).length && !c.history.canUndo && !c.history.canRedo, name + ' 登记残留')
  }
  report(operations.length + ' 组共享数组双面板逐行比对，含撤销、重做、失败回滚和独立卸载')
}
