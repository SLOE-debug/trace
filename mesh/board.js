import { each, html } from '../trace.js'
import { icon } from '../app/icons.js'
import { field, ownerField } from './fields.js'
import { id } from './model.js'

function taskRow(ctx, card, task) {
  const { taskMove, taskRemove } = ctx.actions
  const index = () => card.subtasks.indexOf(task)
  return html`<li data-task=${task.id} ?data-done=${() => task.done}>
    <input type="checkbox" aria-label="完成子任务" ref=${field(ctx, task, 'done', '切换子任务状态')}>
    <input type="text" aria-label="子任务标题" ref=${field(ctx, task, 'title', '编辑子任务')}>
    ${ownerField(ctx, task, '子任务负责人')}
    <div class="mini-actions">
      <button class="reorder" title="上移" ?disabled=${() => index() === 0} @click=${() => taskMove(card, task, -1)}>${icon('up')}</button>
      <button class="reorder" title="下移" ?disabled=${() => index() === card.subtasks.length - 1} @click=${() => taskMove(card, task, 1)}>${icon('down')}</button>
      <button title="删除子任务" @click=${() => taskRemove(card, task)}>${icon('close')}</button>
    </div>
  </li>`
}

function tile(ctx, lane, card) {
  const { actions, editorStore } = ctx
  const active = () => editorStore.current.id === card.id
  return html`<article class="tile" data-card=${card.id} ?data-current=${active}>
    <div class="line tile-head">
      <button class="pick" @click=${() => actions.focus(card)} aria-pressed=${active}>
        <span>PB-${card.id}</span>${() => active() ? '编辑中' : '编辑'}
      </button>
      <span class="person">${() => card.owner.name}</span>
      <button class="tiny reorder" title="列内置顶" ?disabled=${() => lane.cards[0] === card}
        @click=${() => actions.top(lane, card)}>${icon('up')}</button>
    </div>
    <input class="inline-title" type="text" aria-label="看板标题 PB-${card.id}"
      ref=${field(ctx, card, 'title', '修改看板标题')}>
    <div class="line meta">
      <span class="priority" data-priority=${() => card.priority}>${() => card.priority}优先级</span>
      <span class="tag-names">${() => card.tags.join(' · ') || '无标签'}</span>
      <span data-hours>${() => card.hours ?? 0} h</span>
    </div>
    <ul>${each(() => card.subtasks, id, task => taskRow(ctx, card, task))}</ul>
    <div class="line task-actions">
      <button class="text-button" @click=${() => actions.taskAdd(card)}>${icon('plus')}子任务</button>
      <button class="text-button" ?disabled=${() => card.subtasks.length < 2}
        @click=${() => actions.reverse(card.subtasks)}>反转</button>
      <span data-done-count>${() => card.subtasks.filter(t => t.done).length} / ${() => card.subtasks.length}</span>
    </div>
  </article>`
}

export function boardView(ctx) {
  return html`<div id="lanes">
    ${each(() => ctx.boardStore.columns, id, lane => html`<section class="lane" data-lane=${lane.id}>
      <div class="line lane-heading">
        <i></i><h2>${lane.name}</h2><span>${() => lane.cards.length}</span>
        <button class="text-button" ?disabled=${() => lane.cards.length < 2}
          @click=${() => ctx.actions.sort(lane.cards)}>按工时</button>
        <button class="text-button" ?disabled=${() => lane.cards.length < 2}
          @click=${() => ctx.actions.reverse(lane.cards)}>反转</button>
      </div>
      ${each(() => lane.cards, id, card => tile(ctx, lane, card))}
      ${() => lane.cards.length ? null : html`<p class="no-cards">暂无卡片</p>`}
    </section>`)}
  </div>`
}
