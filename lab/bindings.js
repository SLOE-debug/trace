import { each, html } from '../trace.js'
import { createMesh, id } from '../mesh/model.js'
import { commands } from '../mesh/commands.js'
import { field, fields, mirror } from '../mesh/fields.js'

export function bindings() {
  const ctx = createMesh()
  const actions = ctx.actions = commands(ctx)
  const { boardStore: board, teamStore: team, trace } = ctx
  const card = () => board.pinned[0]
  return html`<section class="card" id="bindings">
    <div class="heading">
      <h2>共享编辑与数组联动</h2>
      <a class="button" href="../mesh/">打开联动沙盘</a>
    </div>
    <p>左侧改动会同步到置顶卡片和排期镜像。试着编辑标题、移除标签或调整成员顺序，再撤销。</p>
    <div class="bind-panes">
      ${fields(ctx)}
      <div class="linked-preview">
        <label class="note">置顶卡片标题
          <input type="text" id="pin-title" ref=${field(ctx, card, 'title', '修改置顶标题')}>
        </label>
        <output data-preview>${() => card().owner.name} · ${() => card().hours ?? 0} 小时 · ${() => card().priority}优先级 ·
          ${() => card().review ? '需复核' : '免复核'} · ${() => card().progress}%</output>
        <div class="tag-preview">${each(() => card().tags, tag => tag,
          tag => html`<span class="badge tone-1">${tag}</span>`)}</div>
        ${mirror(ctx)}
        <label class="note">首位成员姓名 · 失焦时去除首尾空格
          <input id="member-name" ref=${field(ctx, () => team.roster[0], 'name', '修改姓名', { lazy: true, trim: true })}>
        </label>
        <div class="actions">
          <button class="button" id="add-person" @click=${actions.addMember}>新增成员</button>
          <button class="button" id="flip-people" @click=${() => actions.reverse(team.members)}>反转成员</button>
          <button class="button" id="flip-tags" @click=${() => actions.reverse(card().tags)}
            ?disabled=${() => card().tags.length < 2}>反转标签</button>
        </div>
        <div class="actions">
          <button class="text-button" id="bind-undo" @click=${trace.undo}
            ?disabled=${() => !trace.history.canUndo}>撤销 (${() => trace.history.undoCount})</button>
          <button class="text-button" id="bind-redo" @click=${trace.redo}
            ?disabled=${() => !trace.history.canRedo}>重做 (${() => trace.history.redoCount})</button>
        </div>
      </div>
    </div>
  </section>`
}
