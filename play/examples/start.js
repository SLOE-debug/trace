import { store, html, mount, tx, undo, history } from 'trace'

const plan = store({
  count: 3,
  hours: 4,
  get total() { return this.count * this.hours }
}, 'plan')

function change(n) {
  tx('调整工单数', () => { plan.count += n })
}

mount(document.querySelector('#app'), () => html`
  <article>
    <h1>预计总工时</h1>
    <strong>${() => plan.total}<small>小时</small></strong>
    <p>${() => plan.count} 张工单 × 每张 ${() => plan.hours} 小时</p>
    <div class="actions">
      <button @click=${() => change(-1)}
        ?disabled=${() => !plan.count}>减少</button>
      <button class="primary" @click=${() => change(1)}>
        增加工单
      </button>
      <button @click=${undo} ?disabled=${() => !history.canUndo}>
        撤销 (${() => history.undoCount})
      </button>
    </div>
  </article>
`)
