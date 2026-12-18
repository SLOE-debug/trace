import { boundary, each, effect, html, mount, own, selector, store, subscriptions } from '../trace.js'

function check(ok, msg) {
  if (!ok) throw Error(msg)
}
async function grouped(host) {
  const base = subscriptions()
  let s
  const stop = mount(host, () => {
    s = store({ a: 1, b: '二', c: null })
    return html`<div data-left=${() => s.a} title="值 ${() => s.b}"><b>${() => s.a}</b><i>${() => s.b}</i>${() => s.c}</div>`
  })
  try {
    const el = host.firstElementChild
    check(subscriptions() === base + 1, '同源动态文本和属性未合并为一条订阅')
    const observer = new MutationObserver(() => {})
    observer.observe(el, { subtree: true, attributes: true, characterData: true, childList: true })
    s.c = '<em>第三</em>'
    await Promise.resolve()
    const changes = observer.takeRecords()
    observer.disconnect()
    check(changes.length === 1 && changes[0].target === el.lastChild &&
      changes[0].type === 'characterData' && !el.querySelector('em'), '文本更新不应改写同组中的其他节点或解析 HTML')
    s.a++
    s.b = '乙'
    s.c = null
    await Promise.resolve()
    check(el.title === '值 乙' && el.dataset.left === '2' && el.textContent === '2乙', '合并槽更新错误')
  } finally { stop() }
}

async function scalarValues(host) {
  let s, reads = 0
  const stop = mount(host, () => {
    s = store({ value: undefined })
    function read() { reads++; return s.value }
    return html`<b>${read}</b><i>前${read}后</i>`
  })
  try {
    const b = host.querySelector('b'), i = host.querySelector('i')
    const values = [undefined, 0, false, '', null, true, 8n, '<em>文本</em>', undefined]
    let text
    for (const [index, value] of values.entries()) {
      s.value = value
      await Promise.resolve()
      const expected = String(value ?? '')
      check(reads === 2 * (index + 1), '标量插值重复求值')
      check(b.textContent === expected && i.textContent === '前' + expected + '后' && !host.querySelector('em'),
        '独立或混合文本中的空值、数字或布尔值异常')
      if (index === 1) text = b.firstChild
      if (index > 1) check(text && text === b.firstChild, '空值切换移除了已有的文本节点')
    }
  } finally { stop() }
}

async function ownedText(host) {
  let s, reads = 0, disposed = 0
  const stop = mount(host, () => {
    s = store({ label: '甲', unrelated: 1 })
    return html`<p title=${() => s.unrelated}>${() => {
      reads++
      own(() => disposed++)
      return s.label
    }}</p>`
  })
  try {
    s.unrelated++
    await Promise.resolve()
    check(reads === 1 && !disposed && host.textContent === '甲', '相邻属性错误地清理了有资源的文本')
    s.label = '乙'
    await Promise.resolve()
    check(reads === 2 && disposed === 1 && host.textContent === '乙', '文本注册的资源没有随读取更新')
  } finally { stop() }
  check(disposed === reads, '文本注册的资源未随根卸载')
}

async function singleRead(host) {
  let state, reads = 0, cleanups = 0, builds = 0
  const stop = mount(host, () => {
    state = store({ name: '甲', extra: '初始', nested: false, branch: false })
    function project() {
      reads++
      const name = state.name
      if (!state.branch) return name
      builds++
      own(() => cleanups++)
      return html`<input .value=${name}><span>${() => state.nested ? html`<b>${() => state.extra}</b>` : name}</span>`
    }
    // The name is read before AND inside the branch. Both uses must be tracked.
    return html`<section title=${() => state.name}><p>${project}</p>${() => state.extra}</section>`
  })
  try {
    const p = host.querySelector('p'), text = p.firstChild
    check(reads === 1 && p.textContent === '甲', '首次文本计算次数不为一')
    state.name = '<b>乙</b>'
    await Promise.resolve()
    check(reads === 2 && text === p.firstChild && text.data === state.name && !p.firstElementChild,
      '普通插值应原位更新文本节点，不能解析标签或重复求值')
    state.branch = true
    await Promise.resolve()
    const editor = p.querySelector('input')
    check(reads === 3 && builds === 1 && editor.value === state.name, '升级到子模板重复计算或丢失首值')
    state.nested = true
    state.extra = '更新'
    await Promise.resolve()
    check(reads === 3 && editor === p.querySelector('input') && p.querySelector('b').textContent === '更新',
      '子模板或相邻槽更新使父分支重新求值')
    state.name = '丙'
    await Promise.resolve()
    check(reads === 4 && builds === 2 && cleanups === 1 && p.querySelector('input').value === '丙',
      '属性与子视图共享依赖时丢失更新')
    state.branch = false
    await Promise.resolve()
    check(reads === 5 && cleanups === 2 && p.textContent === '丙' && !p.firstElementChild,
      '子视图退回标量时清理或写回错误')
  } finally { stop() }
}

async function promote(host) {
  let s, built = 0, closed = 0, nested = 0
  const stop = mount(host, () => {
    s = store({ mode: 0, label: '甲', extra: '其他', show: true, xs: [2, 1] })
    const field = () => {
      if (s.mode === 3) return s.extra
      if (!s.mode) return null
      if (s.mode === 2) return each(() => s.xs, x => x, x => html`<i>${x}</i>`)
      built++
      own(() => closed++)
      const local = store({ n: 1 }, '局部')
      effect(() => { void local.n; return () => nested++ })
      return html`<input .value=${() => String(local.n)}>`
    }
    return html`<section data-label=${() => s.label}>${field}<b>${() => s.label}</b>
      ${() => s.show ? html`<em>镜像</em>` : null}<p>${() => s.label}</p></section>`
  })
  try {
    const em = host.querySelector('em')
    s.mode = 1
    await Promise.resolve()
    const field = host.querySelector('input')
    field.value = '未提交'
    s.label = '乙'
    await Promise.resolve()
    check(built === 1 && !closed && !nested && field === host.querySelector('input') &&
      field.value === '未提交' && em === host.querySelector('em'), '相邻绑定更新导致分支被重复调用、丢失输入或提前清理')
    s.mode = 2
    s.show = false
    await Promise.resolve()
    check(closed === 1 && nested === 1 && !host.querySelector('em') &&
      !host.querySelector('input') && host.querySelectorAll('i').length === 2, '分支转列表未精确清理')
    s.xs.reverse()
    s.label = '丙'
    await Promise.resolve()
    check(host.querySelector('i').textContent === '1' && host.querySelector('p').textContent === '丙', '分支升级后兄弟游标偏离')
    s.mode = 3
    await Promise.resolve()
    s.extra = '分支后仍应刷新'
    await Promise.resolve()
    check(host.textContent.includes(s.extra), '分支退回普通文本后漏追踪新字段')
    s.mode = 0
    await Promise.resolve()
    check(!host.querySelector('i'), '列表回到空文本后存在残留节点')
    s.mode = 1
    await Promise.resolve()
  } finally { stop() }
  check(built === 2 && closed === 2 && nested === 2, '分支卸载没有一一配对')
}

async function fragment(host) {
  let s
  const row = r => html`<div data-key=${r.id} title=${r.title}><b><u>${() => r.title}</u></b>
    <hr><em>${r.id}</em></div><a href="#${r.id}">${() => r.title}</a>`
  const stop = mount(host, () => {
    s = store({ items: [] })
    return html`<aside>头${each(() => s.items, r => r.id, row)}尾</aside>`
  })
  try {
    const el = host.querySelector('aside')
    const observer = new MutationObserver(() => {})
    observer.observe(el, { childList: true })
    s.items = Array.from({ length: 1000 }, (_, id) => ({ id, title: '工单' + id }))
    await Promise.resolve()
    const records = observer.takeRecords()
    observer.disconnect()
    check(records.length === 1 && el.children.length === 2000, '空列表批量挂载应只有一条插入记录')
    const first = el.firstElementChild, last = el.lastElementChild
    s.items.reverse()
    s.items[999] = { id: 0, title: '替换' }
    await Promise.resolve()
    check(first === el.children[1998] && last === el.children[1] && first.title === '替换' &&
      first.firstElementChild.textContent === '替换' && el.textContent.replace(/\s/g, '').endsWith('替换0替换尾'), '多根批量挂载、反向移动、同键换引用时游标错位')
    s.items = []
    await Promise.resolve()
    check(el.textContent === '头尾' && !el.childElementCount, '清空列表损坏了相邻内容')
  } finally { stop() }
}

async function rowLifetime(host) {
  let state, clicks = 0, mounts = 0, cleanups = 0, exits = 0
  const seen = []
  const audit = el => el.dispatchEvent(new Event('audit'))
  function ref() { mounts++; return () => cleanups++ }
  function item(r) {
    own(() => exits++)
    const listener = { handleEvent() { seen.push(r.name) } }
    return html`<button ref=${ref} @click=${() => clicks++} @audit=${listener} title=${() => r.name}>
      ${() => r.name}${() => r.open ? html`<span>${() => r.name}</span>` : null}
    </button>`
  }
  const stop = mount(host, () => {
    state = store({ list: [{ id: 1, name: '原始', open: true }, { id: 2, name: '乙', open: false }] })
    return each(() => state.list, r => r.id, item)
  })
  await Promise.resolve()
  const [button, second] = host.querySelectorAll('button')
  const label = button.querySelector('span')
  try {
    const retained = state.list[0]
    for (let i = 0; i < 10; i++) {
      retained.name += i
      state.list.reverse()
      await Promise.resolve()
    }
    button.click()
    audit(button)
    check(seen.length === 1 && seen[0] === retained.name, '对象监听器被当成普通属性或重复绑定')
    check(clicks === 1 && button.querySelector('span') === label && label.textContent === retained.name &&
      mounts === 2 && !exits && !cleanups, '文本重跑误移除行事件、引用或兄弟分支')
    state.list[0] = { id: 1, name: '新引用', open: false }
    await Promise.resolve()
    retained.name = '旧数据'
    await Promise.resolve()
    check(button === host.querySelector('button') && button.title === '新引用' &&
      !button.querySelector('span') && cleanups === 1 && exits === 1 && mounts === 3, '同键换引用的行生命周期错误')
    button.click()
    audit(button)
    check(seen.length === 2 && seen[1] === '新引用', '同键换引用时仍调用旧对象监听器')
    state.list.shift()
    await Promise.resolve()
    button.click()
    audit(button)
    audit(second)
    check(seen.length === 3 && seen[2] === '乙', '移除行后对象监听器没有按行清理')
    check(clicks === 2 && exits === 2 && cleanups === 2, '移除行后未精确清理引用和事件')
  } finally { stop() }
  audit(second)
  check(seen.length === 3, '根卸载后仍可触发对象监听器')
  check(mounts === cleanups && exits === mounts, '根卸载后仍有行资源')
}

async function selectedText(host) {
  const reads = []
  let s
  const stop = mount(host, () => {
    s = store({ index: 1 })
    const selected = selector(() => s.index)
    return each(() => [1, 2, 3, 4], x => x, id => html`<b>${() => {
      reads.push(id)
      return selected(id) ? '选中' : '空闲'
    }}</b>`)
  })
  try {
    reads.length = 0
    s.index = 4
    await Promise.resolve()
    check(reads.length === 2 && reads.includes(1) && reads.includes(4) &&
      host.textContent === '空闲空闲空闲选中', '文本中的 selector 只应唤醒旧行和新行')
  } finally { stop() }
}

async function firstError(host) {
  let clean = 0
  const stop = mount(host, () => {
    const state = store({ id: 1 })
    const current = selector(() => state.id)
    return boundary(() => html`<p>${() => {
      own(() => clean++)
      effect(() => { void state.id; return () => clean++ })
      if (current(1)) throw Error('捕获成功')
      return null
    }}</p>`, error => error.message)
  })
  try {
    check(host.textContent === '捕获成功' && clean === 2, '首次计算失败后局部清理没有执行')
  } finally { stop() }
}

async function shape(host) {
  const row = data => html`<section><span>${data.value}</span><div title=${data.id}><b>${() => data.id}</b></div></section>`
  let s
  const stop = mount(host, () => {
    s = store({ records: [{ id: '工单', value: '静态' }], title: '动态' })
    return each(() => s.records, r => r.id, row)
  })
  const old = host.querySelector('span')
  try {
    for (const [value, text] of [
      [() => s.title, '动态'],
      [() => html`<b>${() => s.title + '分支'}</b>`, '动态分支'],
      [html`<i>直接嵌套</i>`, '直接嵌套'],
      ['静态', '静态'],
      [null, ''],
      ['非空', '非空'],
      [undefined, '']
    ]) {
      s.records[0] = { id: '工单', value }
      await Promise.resolve()
      check(old === host.querySelector('span') && old.textContent === text &&
        old.nextElementSibling.textContent === '工单', '同键换引用时单文本槽改变类型导致错位')
    }
  } finally { stop() }
}

async function recover(host) {
  let s
  const stop = mount(host, () => {
    s = store({ n: 0, get amount() { return this.n * 2 } })
    const matches = selector(() => s.n)
    return boundary(() => html`<main>${() => {
      if (matches(1)) throw Error('局部失败')
      return s.amount + s.amount
    }}</main>`, e => html`<em>${e.message}</em>`)
  })
  try {
    check(host.textContent === '0', '重复读取计算属性失败')
    s.n = 1
    await Promise.resolve()
    check(host.textContent === '局部失败', '分组文本出错没有被边界捕获')
  } finally { stop() }
}
export async function checkCold(report) {
  const host = document.createElement('div')
  for (const [fn, label] of [
    [grouped, '同源文本与属性共用一条订阅，未变更的节点不写入'],
    [scalarValues, '数字、布尔值、空值和含标签的文本在独立与混合插值中原位切换'],
    [ownedText, '文本绑定主动登记资源时只在自身更新或卸载时清理'],
    [singleRead, '标量只读一次且原位更新，首次返回子视图后精确保留共享依赖'],
    [promote, '文本升级为独立分支、列表再回到文本，保留兄弟表单和清理顺序'],
    [fragment, '千行多根模板一次上树，深层游标、换引用及清空后两侧锚点正确'],
    [shape, '同一单元格切换静态文本、动态文本、嵌套模板和空值'],
    [rowLifetime, '行内绑定反复更新、换引用与移除时，事件、挂载和分支清理一一配对'],
    [selectedText, '纯文本选中标记仅通知旧行和新行'],
    [firstError, '首次投影失败时立即清理局部状态和订阅'],
    [recover, '选中器与计算属性在文本异常后释放，错误边界显示局部提示']
  ]) {
    const before = subscriptions()
    await fn(host)
    check(subscriptions() === before, label + ' · 订阅没有回到基线')
    report(label)
  }
}
