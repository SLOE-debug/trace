// Loaded only by compare.mjs. The fixture supplies local production modules in an import map.
import { generateRows } from './bench/workload.js'
import { viewport } from './plugins/viewport.js'
import { selection } from './tests/chromium/selection.js'
import { html, mount, each, store, subscriptions } from './trace.js'
import * as v1 from 'solid-v1'
import * as v2 from 'solid-js'
import * as dom1 from 'solid-v1/web'
import * as dom2 from '@solidjs/web'

const seed = generateRows(1000)
const body = document.querySelector('tbody')
const template = document.createElement('template')
template.innerHTML = '<tr role="row">' + '<td role="cell"> </td>'.repeat(4) + '</tr>'
const frame = () => new Promise(requestAnimationFrame)
const tick = async () => { await Promise.resolve(); await Promise.resolve() }
const cases = ['reverse', 'swap', 'rotate', 'hours', 'blocks', 'pairs']

function order(op) {
  if (op === 'reverse') return seed.toReversed()
  if (op === 'swap') {
    const rows = seed.slice()
    rows[1] = seed[998]
    rows[998] = seed[1]
    return rows
  }
  if (op === 'rotate') return [...seed.slice(1), seed[0]]
  if (op === 'hours') return seed.toSorted((a, b) => a.hours - b.hours)
  if (op === 'blocks') return [...seed.slice(0, 250), ...seed.slice(750), ...seed.slice(250, 750)]
  if (op === 'pairs') return seed.map((_, i) => seed[i ^ 1])
  return seed
}

function traceList(slot, view) {
  let state
  const stop = mount(body, () => {
    state = store({ op: 'start', get rows() { return view.project(order(this.op)) } })
    return each(() => state.rows, slot ? (_, i) => i : r => r.id, r =>
      html`<tr role="row" data-id=${r.id}><td role="cell">${r.id}</td><td role="cell">${r.title}</td><td role="cell">${r.owner}</td><td role="cell">${r.hours}</td></tr>`)
  })
  return { stop, set(op) { state.op = op } }
}

// Direct writes to the same four text nodes as the Trace template, without a JSX build.
function bind(tr, row) {
  tr.setAttribute('data-id', row.id)
  let cell = tr.firstChild
  cell.firstChild.data = row.id
  cell = cell.nextSibling
  cell.firstChild.data = row.title
  cell = cell.nextSibling
  cell.firstChild.data = row.owner
  cell.nextSibling.firstChild.data = row.hours
}

function solidList(second, slot, view) {
  const api = second ? v2 : v1
  const dom = second ? dom2 : dom1
  const [op, set] = api.createSignal('start')
  const stop = dom.render(() => api.createComponent(slot && !second ? api.Index : api.For, {
    get each() { return view.project(order(op())) },
    keyed: !slot,
    children(item) {
      const tr = template.content.firstChild.cloneNode(true)
      if (!slot) bind(tr, item)
      else if (second) api.createRenderEffect(item, value => bind(tr, value))
      else api.createRenderEffect(() => bind(tr, item()))
      return tr
    }
  }), body)
  return { stop, set }
}

async function setup(engine, mode) {
  const t = performance.now()
  const slot = mode === 'slot'
  const view = mode === 'bare' ? { project: rows => rows } :
    viewport({ virtual: mode === 'window' }, () => { throw Error('固定测试视口意外变化') })
  const list = engine === 'trace' ? traceList(slot, view) : solidList(engine === 'solid2', slot, view)
  await tick()
  view.attach?.(body)
  const mount = performance.now() - t
  await frame()
  await frame()
  if (body.childElementCount !== (mode === 'window' ? 25 : 1000)) throw Error(engine + ' 初始行数错误')
  const original = [...body.children]
  return {
    set: list.set, mount,
    verify(op) {
      const rows = order(op)
      if (body.childElementCount !== original.length) throw Error('行数变化')
      for (let i = 0; i < original.length; i++) {
        const tr = body.children[i], r = rows[i]
        if (+tr.dataset.id !== r.id || tr.cells[1].textContent !== r.title ||
          tr.cells[2].textContent !== r.owner || +tr.cells[3].textContent !== r.hours)
          throw Error(engine + ' 行数据错误')
        if (mode === 'keyed' && tr !== original[r.id - 1]) throw Error('节点身份变化')
        if (slot && tr !== original[i]) throw Error('槽位被替换')
      }
    },
    async stop() {
      view.dispose?.()
      list.stop()
      await tick()
      if (body.children.length || subscriptions()) throw Error(engine + ' 未完全卸载')
    }
  }
}

async function sample({ engine, mode, offset }) {
  const list = await setup(engine, mode)
  const rows = []
  try {
    for (let i = 0; i < cases.length; i++) {
      const op = cases[(i + offset) % cases.length]
      await frame()
      const t = performance.now()
      list.set(op)
      await tick()
      const ms = performance.now() - t
      await frame()
      rows.push({ op, ms, raf: performance.now() - t })
      list.verify(op)
      list.set('start')
      await tick()
      await frame()
    }
    return { engine, mode, mount: list.mount, rows }
  } finally { await list.stop() }
}

async function behavior(engine) {
  const list = await setup(engine, 'bare')
  const input = document.createElement('input')
  const target = body.children[1]
  input.value = 'unchanged'
  target.cells[1].append(input)
  input.focus({ preventScroll: true })
  input.setSelectionRange(2, 5)
  list.set('swap')
  await tick()
  const focus = document.activeElement === input && input.selectionStart === 2 && input.selectionEnd === 5
  input.remove()
  list.set('start')
  await tick()

  const moves = {}
  let count = 0
  const record = records => { for (const r of records) count += r.addedNodes.length }
  const observer = new MutationObserver(record)
  observer.observe(body, { childList: true })
  try {
    for (const op of cases) {
      count = 0
      list.set(op)
      await tick()
      record(observer.takeRecords())
      moves[op] = count
      list.verify(op)
      list.set('start')
      await tick()
      observer.takeRecords()
    }
  } finally {
    observer.disconnect()
    await list.stop()
  }
  return { focus, moves }
}

window.control = { sample, behavior, cases, selection }
