import { each, html, mount, store, subscriptions } from '../trace.js'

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
    check(subscriptions() === before, '复用测试的订阅没有释放')
    report('无原子移动时保留节点。按位置交换只重绑两行，事件与订阅指向新数据')
  } finally { host.remove() }
}
