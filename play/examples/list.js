import { store, html, mount, each, selector } from 'trace'

const board = store({
  current: 2,
  items: [
    { id: 1, name: '检查导出报表' },
    { id: 2, name: '确认上线时间' },
    { id: 3, name: '更新使用说明' }
  ]
})

mount(document.querySelector('#app'), () => {
  const selected = selector(() => board.current)
  const row = item => html`
    <button class="ticket ${() => selected(item.id) ? 'on' : ''}"
      aria-pressed=${() => selected(item.id)}
      @click=${() => board.current = item.id}>
      PB-00${item.id}　${item.name}
    </button>`

  return html`
    <article>
      <h1>选择工单</h1>
      <p>当前选中 PB-00${() => board.current}</p>
      ${each(() => board.items, item => item.id, row)}
      <button @click=${() => board.items.reverse()}>倒序排列</button>
    </article>
  `
})
