import { html, mount, own } from '../trace.js'
import { createMesh } from './model.js'
import { commands } from './commands.js'
import { boardView } from './board.js'
import { healthCheck } from './health.js'
import { toolbar, strips, editor, summary, timeline } from './panels.js'

export function sandbox() {
  const ctx = createMesh()
  ctx.actions = commands(ctx)
  ctx.health = healthCheck(ctx)
  function keydown(event) {
    if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    event.preventDefault()
    if (key === 'y' || event.shiftKey) ctx.trace.redo()
    else ctx.trace.undo()
  }
  document.addEventListener('keydown', keydown)
  own(() => document.removeEventListener('keydown', keydown))
  return html`<div id="mesh" ref=${ctx.health.attach}>
    ${toolbar(ctx)}
    ${strips(ctx)}
    <div class="arena">
      <div class="main-board">${boardView(ctx)}${timeline(ctx)}</div>
      <div class="rail">${editor(ctx)}${summary(ctx)}</div>
    </div>
  </div>`
}

export const unmount = mount(document.querySelector('main'), sandbox)
