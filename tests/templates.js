import { boundary, each, effect, html, mount, store, subscriptions } from '../trace.js'

function check(value, message) {
  if (!value) throw Error(message)
}
const tick = () => Promise.resolve()

async function attributes(host) {
  let model
  const stop = mount(host, () => {
    model = store({ open: true, width: 14, name: '价格', html: '" onclick="alert(1)' })
    return html`<section class="card ${() => model.open ? 'on' : ''} size-${() => model.width}"
      data-compare="价格 > ${() => model.width}，且 < ${() => model.width + 1}"
      data-mix='${1}${2}-${() => model.name}${null}' title="报价 ${() => model.html}"
      style="width: ${() => model.width}px; height: ${() => model.width + 1}px">
      <input .readOnly=${() => model.open} .value="工单 V.1 ${() => model.name}" />
      <span data-s=${null} data-static="P${1}${2}">值 = ${() => model.width}</span>
    </section>`
  })
  try {
    const box = host.firstElementChild, input = box.querySelector('input')
    const span = box.querySelector('span')
    check(box.className === 'card on size-14' && box.dataset.mix === '12-价格', '双引号或单引号混合属性错误')
    check(box.dataset.compare === '价格 > 14，且 < 15', '带比较符的引号属性错误')
    check(box.title === '报价 ' + model.html && !box.hasAttribute('onclick'), '动态值被拼进了 HTML')
    check(box.style.width === '14px' && box.style.height === '15px', '混合 style 初始值错误')
    check(input.readOnly && input.value === '工单 V.1 价格', '属性名大小写或属性内插值错误')
    check(span.textContent === '值 = 14' && span.dataset.static === 'P12' &&
      !span.hasAttribute('data-s'), '等号文本、静态混拼或空值属性错误')
    input.value = '用户正在输入'
    model.width = 42
    await tick()
    check(input.value === '用户正在输入', '同模板的其他属性更新误覆盖了输入')
    model.width = 57
    model.open = false
    model.name = '新报价'
    await tick()
    check(box === host.firstElementChild && box.className === 'card  size-57' &&
      box.style.height === '58px' && input.value === '工单 V.1 新报价' && !input.readOnly, '更新混合属性时重建了节点或漏掉依赖')
  } finally { stop() }
}

async function svg(host) {
  let model
  const dot = id => html`<circle data-id=${id} cx=${id} cy="12" r=${() => model.r}/>`
  const stop = mount(host, () => {
    model = store({ r: 4, ids: [2, 5], width: 12, label: '圆' })
    return html`<svg viewBox="0 0 ${() => model.width} 24">
      <circle r=${() => model.r} />
      <g>${each(() => model.ids, x => x, dot)}</g>
      ${() => model.r ? dot(9) : null}
      <text>${() => model.label}</text>
      <foreignObject>${() => html`<div>${() => model.label}</div>`}</foreignObject>
    </svg>`
  })
  try {
    const root = host.querySelector('svg'), shapes = [...root.querySelectorAll('circle')]
    check(root.namespaceURI === 'http://www.w3.org/2000/svg' && shapes.length === 4 &&
      shapes.every(c => c instanceof SVGCircleElement && c.r.baseVal.value === 4), 'SVG 完整图形或子模板命名空间错误')
    check(root.querySelector('div') instanceof HTMLDivElement, 'foreignObject 内的 HTML 命名空间错误')
    model.r = 7
    model.width = 42
    model.ids.reverse()
    model.label = '新值'
    await tick()
    check(root.viewBox.baseVal.width === 42 && shapes[0].r.baseVal.value === 7 &&
      root.querySelector('g').lastElementChild === shapes[1] && root.querySelector('text').textContent === '新值',
    'SVG 混合属性、子节点调序或文本没有随数据更新')
    model.r = 0
    await tick()
    check(!shapes[3].isConnected, 'SVG 分支没有卸载')
  } finally { stop() }
}

async function references(host) {
  let model, node, disposed = 0, attached = 0, caught
  const stop = mount(host, () => {
    model = store({ yes: true, ids: [1, 2], get count() { return this.ids.length } })
    return html`${() => model.yes ? html`<input ref=${el => {
      check(el.isConnected, 'ref 早于 DOM 挂载')
      attached++
      el.title = String(model.count)
      node = el
      el.focus()
      return () => disposed++
    }}>` : null}
    ${each(() => model.ids, n => n, n => html`<i ref=${() => () => disposed++}>${n}</i>`)}
    ${boundary(() => html`<b ref=${() => { throw Error('挂载异常') }}>未完成</b>`,
      e => { caught = e; return '已隔离' })}`
  })
  await tick()
  check(node?.isConnected && document.activeElement === node && caught?.message === '挂载异常' &&
    host.textContent.includes('已隔离'), 'ref 无法聚焦或错误未隔离')
  model.ids.push(3)
  await tick()
  check(attached === 1 && node.title === '2', 'ref 读取 getter 时被错误地重新挂载')
  model.yes = false
  model.ids.shift()
  await tick()
  check(!node.isConnected && disposed === 2, 'ref 离开分支或列表时没有清理')
  stop()
  check(disposed === 4, '根卸载时 ref 没有清理')
  let stale = false
  mount(host, () => html`<div ref=${() => { stale = true }}>`)()
  await tick()
  check(!stale, '卸载后仍调用了挂载回调')
}

async function errors(host) {
  let state, old, count = 0, cleaned = 0
  const render = () => {
    effect(() => () => cleaned++)
    return html`<button @click=${() => count++}>${() => {
      if (state.broken) throw Error('坏值')
      return state.n
    }}</button>`
  }
  const stop = mount(host, () => {
    state = store({ broken: false, n: 1, retry: 0 })
    return html`<output>${() => state.n}</output>
      ${boundary(() => { throw Error('初次') }, e => html`<i>${e.message}</i>`)}
      ${() => { void state.retry; return boundary(render, e => html`<b>${e.message}</b>`) }}
      ${boundary(() => html`<mark>应被完全清理</mark>${boundary(() => { throw Error() }, () => { throw Error('内层') })}`,
        e => html`<small>${e.message}</small>`)}`
  })
  try {
    check(host.querySelector('i')?.textContent === '初次' &&
      !host.querySelector('mark') && host.querySelector('small')?.textContent === '内层', '初次渲染或嵌套错误边界失效')
    old = host.querySelector('button')
    state.broken = true
    state.n++
    await tick()
    old.click()
    check(cleaned === 1 && count === 0 && !old.isConnected && host.querySelector('b')?.textContent === '坏值' &&
      host.querySelector('output').value === '2', '更新错误未隔离或原分支没有清理')
    state.broken = false
    state.retry++
    await tick()
    check(host.querySelector('button')?.textContent === '2' && !host.querySelector('b'), '重置错误边界失败')
  } finally { stop() }
  check(cleaned === 2, '错误恢复后没有释放订阅')
}

export async function checkTemplates(report) {
  const baseline = subscriptions()
  const host = document.createElement('section')
  host.className = 'probe'
  document.body.append(host)
  try {
    for (const [test, name] of [
      [attributes, '多插值属性、样式、大小写和文本安全'],
      [svg, '原生 SVG、子模板、列表和 foreignObject'],
      [references, '挂载后聚焦、分支清理和取消排队回调'],
      [errors, '初始、更新和嵌套错误隔离，重置后重新渲染']
    ]) {
      await test(host)
      check(subscriptions() === baseline, name + ' 存在遗留订阅')
      report(name)
    }
  } finally { host.remove() }
}
