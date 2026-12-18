import { html, each } from '../trace.js'
import { bind } from '../plugins/bind.js'
import { id, labels, priorities } from './model.js'

export function field(ctx, target, key, label, options) {
  return bind(target, key, { tx: label, transaction: ctx.trace.tx, ...options })
}

export function ownerField(ctx, target, name) {
  return html`<select aria-label=${name} data-field="owner"
    ref=${field(ctx, target, 'owner', '调整负责人', { by: id })}>
    ${each(() => ctx.teamStore.roster, id, member =>
      html`<option value=${member.id} .item=${member}>${() => member.name}</option>`)}
  </select>`
}

export function fields(ctx) {
  const current = () => ctx.editorStore.current
  const edit = (key, label, options) => field(ctx, current, key, label, options)
  return html`<div class="linked-fields">
    <label class="full">卡片标题
      <input type="text" data-field="title" ref=${edit('title', '修改卡片标题')}>
    </label>
    <label>负责人${ownerField(ctx, current, '卡片负责人')}</label>
    <label>预计工时
      <input type="number" data-field="hours" step="0.5" min="0" ref=${edit('hours', '调整工时', { number: true })}>
    </label>
    <label class="full"><span>执行进度<b data-summary="progress">${() => current().progress}%</b></span>
      <input type="range" data-field="progress" min="0" max="100" ref=${edit('progress', '调整进度')}>
    </label>
    <div class="full choice-line" role="group" aria-label="优先级">
      <span>优先级</span>
      ${each(() => priorities, p => p, p => html`<label>
        <input type="radio" name="priority" value=${p} ref=${edit('priority', '修改优先级')}>${p}
      </label>`)}
      <label class="review"><input type="checkbox" data-field="review" ref=${edit('review', '切换复核')}>需复核</label>
    </div>
    <div class="full">
      <div class="field-label">任务标签
        <button class="text-button" data-do="remove-tag" @click=${ctx.actions.removeTag}
          ?disabled=${() => !current().tags.length}>移除中间项</button>
      </div>
      <div class="choice-line" role="group" aria-label="任务标签">
        ${each(() => labels, t => t, t => html`<label>
          <input type="checkbox" name="tags" value=${t} ref=${edit('tags', '切换标签')}>${t}
        </label>`)}
      </div>
    </div>
    <label class="full">同一组标签 · 可多选
      <select multiple size="4" data-field="tags" ref=${edit('tags', '选择标签')}>
        ${each(() => labels, t => t, t => html`<option value=${t}>${t}</option>`)}
      </select>
    </label>
    <label class="full"><span>备注<small>停顿 300 毫秒后保存</small></span>
      <textarea rows="2" data-field="note" ref=${edit('note', '修改备注', { debounce: 300 })}></textarea>
    </label>
  </div>`
}

export function mirror(ctx) {
  const focus = () => ctx.sprintStore.focus
  return html`<div class="focus-mirror">
    <div class="field-label">排期镜像 · 可直接编辑<small>${() => focus().owner.name}</small></div>
    <div role="textbox" aria-label="排期镜像标题" data-field="editable" contenteditable="plaintext-only"
      ref=${field(ctx, focus, 'title', '修改排期标题')}></div>
    <p data-focus-note>${() => focus().note || '暂无备注'}</p>
  </div>`
}
