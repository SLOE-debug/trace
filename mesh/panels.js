import { each, html } from '../trace.js'
import { icon } from '../app/icons.js'
import { field, fields, mirror } from './fields.js'
import { id, labels } from './model.js'

export function toolbar({ actions, trace, health }) {
  const { history, undo, redo } = trace
  return html`<div class="toolbar">
    <div class="line controls">
      <h1>联动沙盘</h1>
      <button class="button" data-do="rename" title="跨 store 改名，修改排期中的当前卡片" @click=${actions.rename}>跨面板改名</button>
      <button class="button" data-do="member" @click=${actions.renameMember}>成员改名扩散</button>
      <button class="button" data-do="move" title="跨列 splice 搬移到下一列首位" @click=${actions.move}>跨列搬移</button>
      <button class="button" data-do="burst" @click=${actions.burst}>数组变异连击</button>
      <div class="line travel">
        <button class="button" title="Ctrl + Z" data-do="undo" @click=${undo} ?disabled=${() => !history.canUndo}>
          ${icon('undo')}撤销 (${() => history.undoCount})</button>
        <button class="button" title="Ctrl + Y" data-do="redo" @click=${redo} ?disabled=${() => !history.canRedo}>
          ${icon('redo')}重做 (${() => history.redoCount})</button>
      </div>
      <button id="health" @click=${health.run} aria-live="polite" title="点击重新核对数据与页面">正在核对</button>
    </div>
    <p id="problem" role="alert" hidden></p>
  </div>`
}

export function strips(ctx) {
  const { boardStore: board, teamStore: team, actions } = ctx
  return html`<div class="strips">
    <section class="panel" id="pins">
      <div class="line"><h2>置顶收藏</h2><small>最近编辑的两张卡片</small></div>
      <div class="pin-list">
        ${each(() => board.pinned, id, card => html`<div class="pin" data-pin=${card.id}>
          <button class="text-button" @click=${() => actions.focus(card)}>PB-${card.id}</button>
          <input type="text" aria-label="置顶标题 PB-${card.id}" ref=${field(ctx, card, 'title', '修改置顶标题')}>
          <span>${() => card.owner.name}</span>
        </div>`)}
      </div>
    </section>
    <section class="panel" id="people">
      <div class="line">
        <h2>成员池</h2><small>离开输入框时保存</small>
        <button class="text-button" data-do="sort-members" @click=${actions.sortMembers}>按姓名排序</button>
        <button class="text-button" data-do="add-member" @click=${actions.addMember}>${icon('plus')}新增</button>
      </div>
      <div class="member-list">
        ${each(() => team.roster, id, person => html`<div data-member=${person.id}>
          <input type="text" aria-label="成员姓名 ${person.id}" maxlength="12"
            ref=${field(ctx, person, 'name', '修改成员姓名', { trim: true, lazy: true })}>
          <button class="tiny" title="移除并转交任务" ?disabled=${() => team.roster.length < 2}
            @click=${() => actions.memberRemove(person, false)}>${icon('close')}</button>
        </div>`)}
        <button class="text-button" data-do="hole" ?disabled=${() => team.roster.length < 2}
          @click=${() => actions.memberRemove(team.roster.at(-1), true)}
          title="删除末位成员并保留数组空位">删除末位并留空</button>
      </div>
    </section>
  </div>`
}

export function editor(ctx) {
  const board = ctx.boardStore
  const current = () => ctx.editorStore.current
  return html`<aside class="panel" id="editor">
    <div class="line"><h2>编辑卡片</h2><small>PB-${() => current().id}</small></div>
    <div class="totals">
      <div>预计工时<strong data-total="hours">${() => board.hours} h</strong></div>
      <div>子任务完成<strong data-total="tasks">${() => board.done} / ${() => board.tasks.length}</strong></div>
      <div>完成率<strong data-total="rate">${() => board.rate}%</strong></div>
    </div>
    ${fields(ctx)}
  </aside>`
}

export function summary(ctx) {
  const board = ctx.boardStore
  return html`<section class="panel" id="summary">
    <div class="line"><h2>全局汇总</h2><small>共 ${() => board.cards.length} 张卡片</small></div>
    <h3>成员工时</h3>
    <div class="loads">${each(() => ctx.teamStore.roster, id, person => html`<div data-load=${person.id}>
      <span>${() => person.name}</span><b>${() => board.workload.get(person.id)} h</b>
    </div>`)}</div>
    <h3>标签分布</h3>
    <div class="counts">${each(() => labels, l => l, tag => html`<span data-tag=${tag}>
      ${tag} <b>${() => board.counts[labels.indexOf(tag)]}</b>
    </span>`)}</div>
  </section>`
}

export function timeline(ctx) {
  const sprint = ctx.sprintStore
  return html`<section class="panel" id="timeline">
    ${mirror(ctx)}
    <h3>排期队列</h3>
    <div class="queue">${each(() => sprint.queue, id, card => html`<button data-queue=${card.id}
      aria-pressed=${() => sprint.focus === card} @click=${() => ctx.actions.focus(card)}>
      <small>PB-${card.id}</small><span>${() => card.title}</span><small>${() => card.owner.name}</small>
    </button>`)}</div>
  </section>`
}
