import { effect, selector, store, subscriptions } from '../../trace.js'
import * as v1 from 'solid-v1'
import * as v2 from 'solid-js'

// Isolate selection cost. All engines receive the very same mounted nodes.
function trace(rows, mark) {
  let state
  const stop = effect(() => {
    state = store({ id: 0 })
    const selected = selector(() => state.id)
    rows.forEach((tr, i) => effect(() => { mark(tr, selected(i)) }))
  })
  return { stop, set(id) { state.id = id } }
}

function solid(api, rows, mark) {
  return api.createRoot(stop => {
    const [id, set] = api.createSignal(0)
    if (api === v1) {
      const selected = api.createSelector(id)
      rows.forEach((tr, i) => api.createRenderEffect(() => mark(tr, selected(i))))
    } else {
      // Use Solid 2's incremental projection. Only touch the two keys that change.
      let previous
      const selected = api.createProjection(flags => {
        const next = id()
        if (previous !== undefined) delete flags[previous]
        flags[next] = true
        previous = next
      }, {})
      rows.forEach((tr, i) => api.createRenderEffect(() => !!selected[i], yes => mark(tr, yes)))
    }
    return { set, stop }
  })
}

export async function selection({ engines, size }) {
  const body = document.querySelector('tbody')
  body.dataset.window = 'full'
  const fragment = document.createDocumentFragment()
  const rows = Array.from({ length: size }, (_, i) => {
    const row = fragment.appendChild(document.createElement('tr'))
    row.insertCell().textContent = i + 1
    if (i < 25) row.setAttribute('data-live', '')
    return row
  })
  body.append(fragment)
  const result = {}
  for (const engine of engines) {
    let writes = 0
    function mark(row, yes) {
      writes++
      row.toggleAttribute('data-current', yes)
    }
    const fixture = engine === 'trace' ? trace(rows, mark) : solid(engine === 'solid2' ? v2 : v1, rows, mark)
    const times = []
    try {
      await new Promise(requestAnimationFrame)
      if (writes !== size || !rows[0].hasAttribute('data-current')) throw Error(engine + ' 选中初始值错误')
      for (let block = 0; block < 11; block++) {
        await new Promise(requestAnimationFrame)
        writes = 0
        const t = performance.now()
        for (let j = 0; j < 20; j++) {
          fixture.set(j % 2 ? 0 : size - 1)
          await Promise.resolve()
          await Promise.resolve()
        }
        if (block) times.push((performance.now() - t) / 20)
        if (writes !== 40 || !rows[0].hasAttribute('data-current') || rows.at(-1).hasAttribute('data-current'))
          throw Error(engine + ' 每次切换应写入两行，20 次实际写入 ' + writes)
      }
      result[engine] = times
    } finally { fixture.stop() }
  }
  body.replaceChildren()
  delete body.dataset.window
  if (subscriptions()) throw Error('选择器未清理')
  return result
}
