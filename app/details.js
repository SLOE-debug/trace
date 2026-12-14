import { each, effect, html } from '../trace.js'
import { blankTicket, code, owners, priorities, statuses } from './tickets.js'
import { createDraft } from './draft.js'
import { icon } from './icons.js'

function choices(form, field, label, values, prefix) {
  const { edit, read } = form
  return html`
    <label class="field">
      ${label}
      <span class="select with-icon">
        ${prefix}
        <select name=${field} .value=${() => read(field)} @change=${e => edit(field, e.target.value)}>
          ${each(() => values, value => value, value => html`
            <option value=${value}>${value}</option>`)}
        </select>
        ${icon('chevron')}
      </span>
    </label>`
}

function attributes(form) {
  const { read, edit } = form
  return html`
    <div class="pairs">
      ${choices(form, 'status', '状态', statuses, html`
        <i class="state-dot" data-state=${() => read('status')}></i>`)}
      ${choices(form, 'priority', '优先级', priorities, html`
        <i class="bars" data-level=${() => read('priority')}></i>`)}
      ${choices(form, 'owner', '负责人', owners, html`
        <span class="avatar" aria-hidden="true" data-shade=${() => owners.indexOf(read('owner')) % 4}>
          ${() => read('owner')[0]}
        </span>`)}
      <label class="field">
        预计工时
        <span class="hours-input">
          <input name="hours" type="number" min="0.5" step="0.5" max="999" required
            .value=${() => read('hours')} @input=${e => edit('hours', e.target.value)}>
          <span>小时</span>
        </span>
      </label>
    </div>`
}

function formFields(form) {
  const { read, edit } = form
  return html`
    <label class="field title-field">
      工单标题
      <input name="title" required maxlength="90" placeholder="简要描述需要处理的问题"
        .value=${() => read('title')} @input=${e => edit('title', e.target.value)}>
    </label>
    ${attributes(form)}
    <label class="field">
      标签
      <input name="tags" maxlength="100" placeholder="多个标签用逗号分隔"
        .value=${() => read('tags')} @input=${e => edit('tags', e.target.value)}>
    </label>
    <label class="field">
      工单说明
      <textarea name="note" rows="4" maxlength="1000" placeholder="补充背景、处理要求或验收标准"
        .value=${() => read('note')} @input=${e => edit('note', e.target.value)}></textarea>
    </label>
    ${() => !form.draft.valid && form.draft.dirty ? html`
      <p class="invalid">${() => form.draft.errors.title || form.draft.errors.hours}</p>` : null}`
}

function editor(item, { actions }) {
  const id = item.id
  const form = createDraft(item)
  const { draft, reset, changes } = form
  effect(() => actions.guard(() => draft.dirty))

  function save(event) {
    event.preventDefault()
    if (!draft.valid || !draft.dirty) return
    actions.save(id, changes())
    reset()
  }

  return html`
    <form class="editor" @submit=${save}>
      <div class="detail-heading">
        <h2>${id ? '工单详情' : '新建工单'}</h2>
        ${id ? html`<span class="detail-id">${code(id)}</span>` : null}
        <button type="button" class="icon-button" aria-label="关闭详情"
          @click=${() => actions.open(null)}>${icon('close')}</button>
      </div>
      <div class="editor-fields">${formFields(form)}</div>
      <div class="editor-actions">
        <span class="save-state" role="status" ?data-dirty=${() => draft.dirty}>
          ${() => draft.dirty ? '有未保存的改动' : id ? '已保存' : '填写工单信息'}
        </span>
        ${() => draft.dirty ? html`<button type="button" class="text-button" @click=${reset}>还原</button>` : null}
        <button type="submit" class="button primary" ?disabled=${() => !draft.dirty || !draft.valid}>
          ${id ? '保存修改' : '创建工单'}
        </button>
      </div>
    </form>`
}

function empty({ view, actions }) {
  return html`
    <div class="detail-heading"><h2>工单详情</h2></div>
    <div class="empty">
      ${icon('file')}<h2>选择一条工单</h2>
      <p>点击列表中的工单，查看详情或编辑内容。</p>
      ${() => view.visible.length
        ? html`<button class="button" @click=${() => actions.open(view.visible[0].id)}>查看首条工单</button>`
        : html`<button class="button" @click=${() => actions.open(0)}>新建工单</button>`}
    </div>`
}

export function details(ctx) {
  const { board, view } = ctx
  const blank = blankTicket(), none = { id: -1 }
  return html`
    <aside class="details" aria-label="工单详情" ?data-open=${() => view.current !== null}>
      ${each(() => [view.current === 0 ? blank : board.items[view.current] ?? none],
        item => item.id, item => item.id < 0 ? empty(ctx) : editor(item, ctx))}
    </aside>`
}

export function confirmation({ actions }) {
  return html`
    <dialog id="discard" aria-labelledby="discard-title"
      @cancel=${e => { e.preventDefault(); actions.decide(false) }}>
      <h2 id="discard-title">有未保存的改动</h2>
      <p>继续操作会丢失当前工单中尚未保存的内容。</p>
      <div>
        <button class="button" autofocus @click=${() => actions.decide(false)}>继续编辑</button>
        <button class="button danger" @click=${() => actions.decide(true)}>放弃改动</button>
      </div>
    </dialog>`
}
