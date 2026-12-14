import { html, mount, onTrace, subscriptions } from './trace.js'

const limit = 2048
const prefix = { undo: '撤销 · ', redo: '重做 · ', rollback: '已回滚 · ' }
const clock = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hour12: false })
const count = new Intl.NumberFormat('zh-CN')

function describe(value) {
  if (value === undefined) return '无'
  if (value === null) return '空'
  if (value === '') return '空字符串'
  if (Array.isArray(value)) return '[' + value.join('，') + ']'
  if (typeof value === 'object') {
    if (value.title) return value.id == null ? '标题「' + value.title + '」' : '#' + value.id + ' ' + value.title
    const keys = Object.keys(value)
    return keys.length > 4 ? `${keys.length} 项` : '{' + keys.join(', ') + '}'
  }
  return String(value)
}

function entry(record, { path, oldVal, newVal }) {
  const label = record.type === 'write' ? '直接修改' : (prefix[record.type] ?? '') + record.label
  const from = describe(oldVal), to = describe(newVal)
  const change = from + ' → ' + to + (record.type === 'rollback' ? ' → ' + from : '')
  return { time: clock.format(record.timestamp), label, path, change, type: record.type }
}

function line(data) {
  const row = document.createElement('div')
  row.dataset.type = data.type
  for (const key of ['time', 'label', 'path', 'change']) {
    const cell = document.createElement(key === 'path' ? 'code' : 'span')
    cell.textContent = data[key]
    cell.title = data[key]
    row.append(cell)
  }
  return row
}

// A viewport resize can change the number of live effects without writing to a store.
export function refreshCount(host) {
  const active = host.querySelector('#active')
  if (active) active.textContent = count.format(subscriptions())
}

// The inspector uses no reactive state of its own. Closed drawers only buffer text.
export function inspect(host, initialMs, benchmarkUrl, exampleUrl) {
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = new URL('./styles/inspector.css', import.meta.url)
  document.head.append(style)

  const entries = []
  let queued = false, fresh = 0, disposed = false
  const unmount = mount(host, () => html`
    <div class="trace-drawer">
      <button class="trace-toggle" aria-controls="trace-body" aria-expanded="false" @click=${toggle}>
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 4h18v16H3zM7 9l3 3-3 3m6 0h4"/>
        </svg>
        <strong>状态追踪</strong><span class="trace-latest"></span>
        <span class="trace-metric" title="当前生效的订阅关系数">活跃订阅 <b id="active"></b></span>
        <span class="trace-metric" title="最近一次响应式刷新耗时，首次显示挂载耗时">最近更新 <b id="elapsed"></b> ms</span>
        <svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>
      </button>
      <div id="trace-body" hidden>
        <div class="trace-columns">
          <span>时间</span><span>操作</span><span>状态路径</span>
          <span>旧值 → 新值
            ${exampleUrl ? html`<a class="text-button" href=${exampleUrl}
              target="_blank" rel="noopener">实战示例</a>` : null}
            ${benchmarkUrl ? html`<a class="text-button" href=${benchmarkUrl}
              target="_blank" rel="noopener">性能测试</a>` : null}
            <button class="text-button" @click=${clear}>清空记录</button>
          </span>
        </div>
        <div class="trace-lines" tabindex="0" aria-label="最近 2048 条状态变更"></div>
      </div>
    </div>`)
  const find = selector => host.querySelector(selector)
  const button = find('.trace-toggle'), body = find('#trace-body')
  const lines = find('.trace-lines'), latest = find('.trace-latest')
  const active = find('#active'), elapsed = find('#elapsed')
  refreshCount(host)
  elapsed.textContent = initialMs == null ? '—' : initialMs.toFixed(2)

  function clear() {
    entries.length = fresh = 0
    lines.replaceChildren()
    latest.textContent = '等待状态变更'
  }

  function paint() {
    if (disposed) return
    queued = false
    const last = entries.at(-1)
    if (!last) return
    latest.textContent = `${last.label}　${last.path}　${last.change}`
    if (body.hidden || !fresh) return
    const batch = document.createDocumentFragment()
    for (const data of entries.slice(-fresh)) batch.append(line(data))
    lines.append(batch)
    while (lines.childElementCount > limit) lines.firstElementChild.remove()
    fresh = 0
    lines.scrollTop = lines.scrollHeight
  }

  function toggle() {
    body.hidden = !body.hidden
    button.setAttribute('aria-expanded', String(!body.hidden))
    if (body.hidden) lines.replaceChildren()
    else {
      fresh = entries.length
      paint()
    }
  }

  clear()
  const off = onTrace((record, stats) => {
    for (const patch of record.patches) {
      entries.push(entry(record, patch))
      fresh++
    }
    if (entries.length > limit) entries.splice(0, entries.length - limit)
    if (!queued) {
      queued = true
      active.textContent = count.format(stats.subscriptions)
      elapsed.textContent = stats.ms.toFixed(2)
      queueMicrotask(paint)
    }
  })
  return () => {
    disposed = true
    off()
    clear()
    unmount()
    style.remove()
  }
}
