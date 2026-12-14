import { boundary, createTrace, html, store } from '../trace.js'

function editor(label, id) {
  const { store, tx, history, undo, redo } = createTrace(label)
  const item = store({ done: 0 }, 'tasks')
  const advance = () => tx('完成一项', () => item.done++)
  const progress = () => item.done * 10
  return html`<div class="editor" id=${id}>
    <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" fill="none" stroke-width="3">
      <circle cx="18" cy="18" r="15" stroke="var(--line)"></circle>
      ${() => html`<circle cx="18" cy="18" r="15" transform="rotate(-90 18 18)" pathLength="100"
        stroke="var(--blue)" stroke-dasharray="${progress} 100"/>`}
    </svg>
    <div class="total">
      <strong>${label}</strong>
      <span>${() => item.done} / 10 项</span>
    </div>
    <div class="actions">
      <button class="button add" ?disabled=${() => item.done >= 10} @click=${advance}>完成一项</button>
      <button class="text-button undo" ?disabled=${() => !history.canUndo} @click=${undo}>撤销</button>
      <button class="text-button redo" ?disabled=${() => !history.canRedo} @click=${redo}>重做</button>
    </div>
  </div>`
}

export function editors() {
  return html`<section class="card" aria-labelledby="editor-title">
    <h2 id="editor-title">独立撤销</h2>
    <p>两个项目各自记录操作。撤销其中一个，另一个的完成数保持不变。</p>
    <div class="editors">${editor('设计校对', 'first')}${editor('上线验收', 'second')}</div>
  </section>`
}

export function isolation() {
  const state = store({ broken: false, retry: 0 }, 'preview')
  let button
  const preview = () => html`<div class="preview">
    <strong>${() => {
      if (state.broken) throw Error('预览暂不可用')
      return '预览正常'
    }}</strong>
    <button class="button" id="break" ref=${el => {
      button = el
      if (state.retry) button.focus({ preventScroll: true })
      return () => { button = null }
    }} @click=${() => state.broken = true}>触发预览错误</button>
  </div>`
  const fallback = error => html`<div class="preview failed" role="alert">
    <strong>${error.message}</strong>
    <button class="button" id="recover" ref=${el => el.focus({ preventScroll: true })}
      @click=${() => { state.broken = false; state.retry++ }}>恢复预览</button>
  </div>`
  return html`<section class="card" aria-labelledby="preview-title">
    <h2 id="preview-title">局部错误处理</h2>
    <p>让预览区出错后，可以继续编辑其他区域。恢复后焦点会回到原来的按钮。</p>
    ${() => { void state.retry; return boundary(preview, fallback) }}
  </section>`
}
