import { each, effect, html, mount, own, store, subscriptions } from '../trace.js'

function check(value, message) {
  if (!value) throw Error(message)
}

async function checkMove(host, atomic) {
  if (!atomic) host.moveBefore = undefined
  let state
  const stop = mount(host, () => {
    state = store({ items: [1, 2, 3, 4] }, 'move-test')
    return each(() => state.items, id => id, id => html`<input .value=${String(id).repeat(6)}>`)
  })
  try {
    const field = host.firstElementChild
    field.focus({ preventScroll: true })
    field.setSelectionRange(1, 4)
    state.items = [2, 3, 4, 1]
    await Promise.resolve()
    check(host.lastElementChild === field, '移动时不应重建输入框')
    if (atomic) check(document.activeElement === field &&
      field.selectionStart === 1 && field.selectionEnd === 4, '原子移动丢失焦点或选区')
  } finally {
    stop()
    delete host.moveBefore
  }
}

async function checkSlots(host) {
  let state, renders = 0, clicked = ''
  const stop = mount(host, () => {
    state = store({ items: [{ id: '甲' }, { id: '乙' }, { id: '丙' }] }, 'slot-test')
    return each(() => state.items, (_, i) => i, item => {
      renders++
      return html`<button @click=${() => { clicked += item.id }}>${() => item.id}</button>`
    })
  })
  const old = Array.from(host.children)
  let changes = 0
  const observer = new MutationObserver(records => { changes += records.length })
  observer.observe(host, { childList: true })
  try {
    state.items = state.items.toReversed()
    await Promise.resolve()
    check(renders === 5 && old.every((el, i) => el === host.children[i]), '位置复用更新了未交换的行')
    check(!changes && !observer.takeRecords().length && host.textContent === '丙乙甲', '位置复用发生了结构挪动')
    old[0].click()
    check(clicked === '丙', '事件仍指向原行')
    state.items[0].id = '新'
    await Promise.resolve()
    check(old[0].textContent === '新' && old[2].textContent === '甲', '位置复用留下了过期订阅')
  } finally {
    observer.disconnect()
    stop()
  }
  old[0].click()
  check(clicked === '丙', '注销后仍能点击')
}

async function checkClear(host) {
  let s, cleanup = 0
  const stop = mount(host, () => {
    s = store({ rows: [1, 2, 3] })
    return html`<b>保留</b>${each(() => s.rows, x => x, x => {
      own(() => { cleanup++ })
      return html`<i>${x}</i><small>项</small>`
    })}<em>末尾</em>`
  })
  try {
    const head = host.firstElementChild, tail = host.lastElementChild
    for (let i = 1; i <= 3; i++) {
      s.rows.length = 0
      await Promise.resolve()
      check(host.textContent === '保留末尾' && head === host.firstElementChild &&
        tail === host.lastElementChild && cleanup === i * 3, '清空列表误删兄弟节点或遗留清理任务')
      s.rows.push(3, 2, 1)
      await Promise.resolve()
      check(host.textContent === '保留3项2项1项末尾', '清空后新行插入了错误的位置')
    }
  } finally { stop() }
  check(cleanup === 12, '根卸载时没有清理重新插入的列表项')
}

async function nativeRows(host) {
  let s, clicks = 0, stopped = 0
  const stop = mount(host, () => {
    s = store({ rows: [{ id: 1, value: '甲' }, { id: 2, value: '乙' }] })
    return each(() => s.rows, row => row.id, row => {
      if (row.template) return html`<i>${() => row.value}</i>`
      const el = document.createElement('button')
      const click = () => { clicks++ }
      el.addEventListener('click', click)
      own(() => { el.removeEventListener('click', click); stopped++ })
      effect(() => { el.textContent = row.value })
      return el
    })
  })
  const [a, b] = host.children
  try {
    a.click()
    s.rows.reverse()
    s.rows[0].value = '乙改'
    await Promise.resolve()
    check(host.firstElementChild === b && host.lastElementChild === a && b.textContent === '乙改', '原生行重排后身份错误')
    s.rows.pop()
    await Promise.resolve()
    a.click()
    check(!a.isConnected && stopped === 1 && clicks === 1, '移除原生行没有解除监听')
    for (const template of [true, false, true]) {
      s.rows[0] = { id: 2, value: '替换', template }
      await Promise.resolve()
      check(host.childElementCount === 1 && host.firstElementChild.matches(template ? 'i' : 'button') &&
        host.textContent === '替换', '同键切换模板与原生行后残留旧节点')
    }
    b.click()
    check(stopped === 3 && clicks === 1, '切换原生行没有清理')
  } finally { stop() }
}

export async function checkProjection(report) {
  const before = subscriptions()
  const host = document.createElement('section')
  host.className = 'probe'
  document.body.append(host)
  try {
    if (host.moveBefore) {
      await checkMove(host, true)
      report('原子移动保留输入框身份、焦点和文字选区')
    }
    await checkMove(host, false)
    await checkSlots(host)
    await checkClear(host)
    report('清空多节点列表后原位回填，保留前后元素并清理已移除的行')
    await nativeRows(host)
    report('原生行保留节点、复用订阅，移除和同键切换模板时清理旧事件')
    check(subscriptions() === before, '复用测试的订阅没有释放')
    report('无原子移动时保留节点。按位置交换只重绑两行，事件与订阅指向新数据')
  } finally { host.remove() }
}
