import { effect, html, mount, onTrace } from '../trace.js'
import { createBoard, createViewState, shareSummary } from './model.js'
import { createCommands } from './commands.js'
import { header, sidebar } from './navigation.js'
import { table } from './table.js'
import { confirmation, details } from './details.js'

function flash(host, record) {
  if (record.type === 'rollback') return
  const affected = new Set()
  for (const patch of record.patches) {
    const id = /^board\.items\.(\d+)/.exec(patch.path)?.[1]
    if (id) affected.add(id)
  }
  for (const id of affected) {
    const row = host.ownerDocument.getElementById('ticket-' + id)
    if (row && (row.parentElement.dataset.window !== 'full' || row.hasAttribute('data-live')))
      row.dataset.flash = row.dataset.flash === 'a' ? 'b' : 'a'
  }
}

function interactions(host, { view, actions, viewport }) {
  function reset() {
    if (viewport) viewport.reset()
    else {
      const list = host.querySelector('.table-wrap')
      if (list) list.scrollTop = 0
    }
  }
  effect(() => {
    const term = view.query.trim().toLowerCase()
    if (!term) {
      view.term = ''
      return
    }
    const timer = setTimeout(() => actions.filter({ term }), 120)
    return () => clearTimeout(timer)
  })

  effect(() => {
    // A different result set starts at its first row. Editing a field keeps the scroll position.
    void [view.term, view.status, view.urgent, view.sort, view.ascending]
    reset()
  })

  effect(() => {
    if (!view.confirming) return
    const dialog = host.querySelector('#discard')
    dialog.showModal()
    return () => dialog.close()
  })

  effect(() => {
    function keys(e) {
      if (e.isComposing || e.altKey || view.confirming) return
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key !== 'z' && key !== 'y') return
        e.preventDefault()
        actions.travel(key === 'z' && !e.shiftKey)
      } else if (key === '/' && !e.target.closest?.('input, textarea, select, [contenteditable]')) {
        e.preventDefault()
        host.querySelector('#search').focus()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })

  onTrace(record => {
    flash(host, record)
    if (record.label === '新建工单' && record.type === 'tx') reset()
  })
}

export function start(host, plugin, viewport) {
  const startTime = performance.now()
  const unmount = mount(host, () => {
    const board = createBoard()
    const view = createViewState(board, window.innerWidth > 1240 ? 1000 : null)
    let timer, output
    effect(() => () => clearTimeout(timer))
    const actions = createCommands(board, view, message => {
      output ??= host.querySelector('#pulse-notice')
      clearTimeout(timer)
      output.textContent = message
      timer = setTimeout(() => { output.textContent = '' }, 3600)
    })
    const ctx = { board, view, actions, viewport, summary: shareSummary(board) }
    interactions(host, ctx)
    return html`
      ${header(ctx)}
      <div class="workspace">${sidebar(ctx)}${table(ctx)}${details(ctx)}</div>
      <output class="notice" id="pulse-notice" role="status" aria-live="polite"></output>
      ${confirmation(ctx)}`
  })
  viewport?.attach(host.querySelector('tbody'))
  const detach = plugin?.(performance.now() - startTime)
  return () => {
    detach?.()
    unmount()
  }
}
