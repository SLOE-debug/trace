import { html, mount, each, store, effect, getStores, subscriptions, tx, undo } from '../trace.js'

const tick = () => Promise.resolve()
function check(ok, message) {
  if (!ok) throw Error(message)
}

export async function checkDOM(report) {
  const box = document.createElement('div')
  document.body.append(box)
  const baseline = subscriptions()
  let s
  const initial = {
    show: true, disabled: false, value: '草稿', input: box, query: '',
    list: Array.from({ length: 12 }, (_, i) => ({ id: i, title: '行' + i }))
  }
  let clicks = 0, clean = 0, built = 0
  const detail = () => {
    const local = store({ edit: '测试' }, 'panel')
    effect(() => {
      void local.edit
      return () => { clean++ }
    })
    return html`<button class=${() => s.disabled ? 'off' : 'on'}
      ?disabled=${() => s.disabled} @click=${() => clicks++}>${() => s.value}</button>
      <input .value=${() => local.edit} @input=${e => { local.edit = e.target.value }}>`
  }
  const list = each(
    () => s.list.filter(x => x.title.includes(s.query)),
    item => item.id,
    item => {
      built++
      return html`<i>${() => item.id}</i><button data-id=${() => item.id}
        @click=${() => { item.title += '!' }}>${() => item.title}</button>`
    }
  )
  const unmount = mount(box, () => {
    s = store(initial, 'fixture')
    return html`<main>${() => s.show ? detail() : null}</main>
      <section>${() => list}</section><p>值 = ${() => s.value}</p>
      <input .readOnly=${() => s.disabled}/>`
  })
  const find = q => box.querySelector(q)
  const btn = find('main button'), field = find('input')
  check(s.input === box && btn.className === 'on' && field.value === '测试', '原生绑定')
  btn.click()
  s.disabled = true
  s.value = '<img src="x"><strong>纯文本</strong>'
  await tick()
  check(btn.disabled && btn.className === 'off', '布尔/普通属性')
  check(find('p').textContent === '值 = ' + s.value && find('p + input').readOnly, '等号文本和大小写属性')
  check(btn.textContent === s.value && !find('img,strong'), '不解析动态 HTML')
  field.value = '新值'
  field.dispatchEvent(new Event('input'))
  await tick()
  check(getStores().panel.edit === '新值' && clean === 1, '输入与清理')
  s.disabled = false
  await tick()
  report('属性、事件、文本安全和局部状态')
  s.show = false
  await tick()
  btn.click()
  check(!getStores().panel && clean === 2 && clicks === 1, '已卸载分支无事件、无状态')
  const resting = subscriptions()
  for (let i = 0; i < 50; i++) {
    s.show = true
    await tick()
    s.show = false
    await tick()
    check(subscriptions() === resting, '分支清理后订阅数不一致')
  }
  report('50 轮分支创建和销毁后订阅数保持一致')
  const row = find('[data-id="1"]')
  const other = find('[data-id="11"]')
  s.list.reverse()
  await tick()
  check(find('section button') === other && built === 12, '移动多根列表项')
  check(find('section i').textContent === '11', '多根节点顺序')
  s.query = '行1'
  await tick()
  check(box.querySelectorAll('section i').length === 3 && row === find('[data-id="1"]'), '筛选复用')
  s.query = ''
  s.list = s.list.map(item => item.id === 1 ? {id: 1, title: '换值'} : item)
  await tick()
  check(row === find('[data-id="1"]') && row.textContent === '换值', '同键替换对象')
  row.click()
  await tick()
  check(s.list[10].title === '换值!', '同键替换后事件指向新数据')
  tx('删除', () => { s.list.splice(10, 1) })
  await tick()
  row.click()
  undo()
  await tick()
  check(s.list[10].title === '换值!' && find('[data-id="1"]') !== row, '移除项已解绑')
  report('多根列表项按键排序、筛选、同键换值、删除与撤销')
  s.show = true
  await tick()
  const finalButton = find('main button')
  s.query = '行11'
  unmount()
  finalButton.click()
  await tick()
  check(!box.childNodes.length && clicks === 1 && !getStores().panel && !getStores().fixture, '根销毁')
  check(subscriptions() === baseline, '根销毁后仍有订阅')
  box.remove()
  report('根卸载清空所有订阅与监听')
}
