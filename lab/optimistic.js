import { html, own, store } from '../trace.js'
import { sync } from '../plugins/sync.js'
import { cycle, statuses } from '../app/tickets.js'
import { service } from './server.js'

export function optimistic() {
  const local = store({ status: '待处理', note: '' }, 'local')
  const remote = store({ status: '待处理' }, 'remote')
  const ui = store({
    pending: 0, offline: false, notice: '尚未提交', error: false
  }, 'request')
  const send = service(remote, () => ui.offline || !navigator.onLine)
  const lifetime = new AbortController()
  own(() => lifetime.abort())
  let last = 0

  async function advance(delay) {
    const id = ++last
    ui.pending++
    ui.error = false
    ui.notice = '本页已更新，等待确认'
    try {
      await sync(local, { status: cycle(statuses, local.status) },
        (patch, signal) => send(patch, signal, delay), { signal: lifetime.signal })
      if (id === last) ui.notice = ui.pending > 1 ? '最新提交已确认，等待较早的请求' : '保存成功'
      else if (!ui.error && ui.pending === 1) ui.notice = '较早的回复已忽略，保留最新状态'
    } catch (error) {
      if (error.name !== 'AbortError') {
        ui.error = true
        ui.notice = '连接已断开，未保存的状态已回滚'
      }
    } finally { ui.pending-- }
  }
  function race() {
    advance(1600)
    advance(400)
  }
  function value(title, source, id) {
    return html`<div><span>${title}</span>
      <strong id=${id} class="badge tone-${() => statuses.indexOf(source.status)}">${() => source.status}</strong>
    </div>`
  }
  return html`<section class="card optimistic" aria-labelledby="send-title">
    <div class="heading">
      <h2 id="send-title">即时保存与回滚</h2>
      <label class="check"><input id="offline" type="checkbox" .checked=${() => ui.offline}
        @change=${e => ui.offline = e.target.checked}>模拟断网</label>
    </div>
    <p>推进工单后，本页先显示新状态。断网时只退回本次修改，备注会保留。</p>
    <div class="comparison">
      ${value('本页工单', local, 'local-status')}
      ${value('模拟服务端', remote, 'remote-status')}
    </div>
    <div class="hint">连续提交时，第二次请求会先返回。可以观察较早的回复是否覆盖新状态。</div>
    <label class="note">本地备注
      <input id="local-note" maxlength="80" placeholder="等待确认时也可以输入"
        .value=${() => local.note} @input=${e => local.note = e.target.value}>
    </label>
    <div class="actions">
      <button id="advance" class="button primary" @click=${() => advance(1200)}>推进状态</button>
      <button id="race" class="button" @click=${race}
        ?disabled=${() => ui.offline || !!ui.pending}>连续提交两次</button>
      <span id="in-flight">${() => ui.pending ? ui.pending + ' 笔待确认' : ''}</span>
    </div>
    <output id="receipt" role="status" ?data-error=${() => ui.error}>${() => ui.notice}</output>
  </section>`
}
