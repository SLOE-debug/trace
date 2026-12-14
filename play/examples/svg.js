import { store, html, mount, boundary } from 'trace'

const s = store({ value: 65, broken: false, retry: 0 })

function ring() {
  if (s.broken) throw Error('进度图暂时不可用')
  return html`<svg viewBox="0 0 100 100" width="148" height="148">
    <g fill="none" stroke-width="6" transform="rotate(-90 50 50)">
      <circle cx="50" cy="50" r="43" stroke="#E6E7EB" />
      <circle cx="50" cy="50" r="43" stroke="#2563EB"
        pathLength="100" stroke-dasharray="${() => s.value} 100" />
    </g>
    <text x="50" y="56" text-anchor="middle">${() => s.value}%</text>
  </svg>`
}

const fallback = err => html`<div role="alert">
  <p>${err.message}</p>
  <button @click=${() => { s.broken = false; s.retry++ }}>恢复预览</button>
</div>`

mount(document.querySelector('#app'), () => html`
  <article>
    <h1>验收进度</h1>
    ${() => { void s.retry; return boundary(ring, fallback) }}
    <label>完成比例 · ${() => s.value}%
      <input type="range" .value=${() => s.value}
        @input=${e => s.value = e.target.valueAsNumber}>
    </label>
    <button ?disabled=${() => s.broken}
      @click=${() => s.broken = true}>触发局部错误</button>
  </article>
`)
