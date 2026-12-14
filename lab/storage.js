import { html, own, store } from '../trace.js'
import { persist } from '../plugins/persist.js'

function notebook(indexed) {
  const doc = store({ text: '' }, 'notebook')
  const ui = store({ ready: false, error: '' }, 'saving')
  let live = true
  own(() => { live = false })
  const link = persist(doc, 'pulseboard:lab:note', {
    indexed, onError: () => { if (live) ui.error = '本机存储不可用，请检查浏览器设置或剩余空间。' }
  })
  link.ready.then(() => { if (live) ui.ready = true })
  return html`<div class="notebook">
    <label class="note">共享草稿
      <textarea id="shared-note" rows="4" maxlength="500" ?disabled=${() => !ui.ready}
        placeholder="输入一段文字，再到另一页查看" .value=${() => doc.text}
        @input=${e => doc.text = e.target.value}></textarea>
    </label>
    <div class="actions">
      <a class="button" id="other-tab" href=${indexed ? '?storage=indexed' : '?storage=local'}
        target="_blank" rel="noopener">在新标签页打开</a>
      <button class="text-button" id="erase" ?disabled=${() => !doc.text}
        @click=${() => doc.text = ''}>清空草稿</button>
    </div>
    <output role="status" ?data-error=${() => !!ui.error}>${() => ui.error ||
      (ui.ready ? '自动保存到本机 · ' + doc.text.length + ' / 500 字' : '正在恢复草稿…')}</output>
  </div>`
}

export function storage(route) {
  const indexed = () => route.query.storage === 'indexed'
  return html`<section class="card" aria-labelledby="storage-title">
    <h2 id="storage-title">跨标签页草稿</h2>
    <p>两份草稿分开保存，其他标签页会同步最后保存的内容。</p>
    <div class="segments" role="group" aria-label="存储方式">
      <button id="local" aria-pressed=${() => !indexed()}
        @click=${() => route.query.storage = 'local'}>localStorage</button>
      <button id="indexed" aria-pressed=${indexed}
        @click=${() => route.query.storage = 'indexed'}>IndexedDB</button>
    </div>
    ${() => notebook(indexed())}
  </section>`
}
