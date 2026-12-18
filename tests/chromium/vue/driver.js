import { apply, data, fourColumns } from './workload.js'
import { verify } from './verify.js'
const views = { '?trace': './trace-view.js', '?native': './native-view.js', '?vue': './vue-view.js', '?pinia': './vue-view.js' }
const api = await import(views[location.search])
const root = document.querySelector('main')
const frame = () => new Promise(requestAnimationFrame)
let app, group, kind, originals, weak
const heap = () => performance.memory.usedJSHeapSize

function mount() {
  app = api.create(root, kind, data(group))
}
function dispose() {
  app?.stop()
  app = originals = null
  api.verifyIdle()
}
async function prepare(params) {
  dispose()
  group = params.group
  kind = root.className = fourColumns(group) ? 'four'
    : group === 'form' ? 'form' : ['fanout', 'deep'].includes(group) ? 'cards' : 'list'
  if (!params.op.startsWith('mount')) {
    mount()
    await api.flush()
    if (params.verify && ['pairs', 'swap', 'sort', 'reverse', 'update', 'update4', 'select'].includes(params.op))
      originals = Array.from(root.children)
  }
}

function operate(op, i) {
  if (op.startsWith('mount')) return mount()
  if (op === 'unmount') return dispose()
  if (group !== 'form') return apply(op, app.s, app.writer)
  const [input, , second, select] = root.firstElementChild.children
  if (op === 'input') {
    input.value = '输入内容' + i
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
  } else if (op === 'checkbox') second.click()
  else {
    select.value = '3'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    app.s.people.push({ id: '9', name: '新增成员' })
    app.s.people.reverse()
  }
}

async function exercise(op, timed = false) {
  const times = [], n = op === 'input' ? 24 : 1
  const before = heap()
  if (timed) performance.mark(op + ':start')
  for (let i = 1; i <= n; i++) {
    const start = n > 1 && performance.now()
    operate(op, i)
    await api.flush()
    // Include queued select observers in the same update.
    await Promise.resolve()
    if (n > 1) times.push(performance.now() - start)
  }
  if (timed) performance.mark(op + ':dom')
  return { before, after: heap(), times }
}

async function sample(params) {
  await prepare({ ...params, verify: true })
  // Let the previous mount reach the compositor before changing the rows.
  for (let i = 0; i < 4; i++) await frame()
  const result = await exercise(params.op, true)
  await frame()
  performance.mark(params.op + ':raf')
  await frame()
  const afterFrame = heap()
  const rows = verify(params.op, group, root, app?.s, originals)
  return { ...result, afterFrame, rows }
}

window.duel = {
  sample, prepare, exercise, dispose, mount,
  watch() { weak = new WeakRef(root.firstElementChild) },
  status() { return { count: root.childElementCount, held: !!weak?.deref() } }
}
