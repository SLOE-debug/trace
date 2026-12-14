import { store, html, mount } from 'trace'
import { sync } from 'plugins/sync.js'

const s = store({
  status: '待处理', note: '', offline: true,
  busy: false, message: '等待提交'
})

function send() {
  const failed = s.offline
  return new Promise((ok, fail) => {
    setTimeout(() => failed ? fail(Error('断网')) : ok(), 2000)
  })
}

async function advance() {
  s.busy = true
  s.message = '本页已更新，现在可以输入备注'
  const status = s.status === '待处理' ? '进行中' : '待处理'
  try {
    await sync(s, { status }, send)
    s.message = '保存成功'
  } catch (error) {
    s.message = error.message + '，状态已回滚，备注保留'
  } finally { s.busy = false }
}

mount(document.querySelector('#app'), () => html`
  <article>
    <h1>工单状态 · ${() => s.status}</h1>
    <label>本地备注<input .value=${() => s.note}
      @input=${e => s.note = e.target.value}></label>
    <label><input type="checkbox" .checked=${() => s.offline}
      @change=${e => s.offline = e.target.checked}> 模拟断网</label>
    <button class="primary" @click=${advance}
      ?disabled=${() => s.busy}>推进状态</button>
    <p role="status">${() => s.message}</p>
  </article>
`)
