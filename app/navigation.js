import { html, each, history } from '../trace.js'
import { number, statuses } from './tickets.js'
import { icon } from './icons.js'
import { siteNav } from './site-nav.js'

export function header({ board, actions, summary }) {
  return html`
    <header class="topbar">
      ${siteNav('board')}
      <dl class="metrics" aria-label="全部工单概览">
        <div><dt>工单总数</dt><dd id="total">${() => number(board.total)}</dd></div>
        <div><dt>进行中</dt><dd id="working">${() => number(summary().working)}</dd></div>
        <div><dt>紧急待办</dt><dd id="urgent">${() => number(summary().urgent)}</dd></div>
        <div><dt>预计总工时</dt><dd id="hours">${() => number(summary().hours)}<small>小时</small></dd></div>
      </dl>
      <div class="history">
        <button id="undo" class="button" title="撤销上一步操作 (Ctrl+Z)"
          ?disabled=${() => !history.canUndo} @click=${() => actions.travel(true)}>
          ${icon('undo')}<span>撤销 (${() => history.undoCount})</span>
        </button>
        <button id="redo" class="button" title="重做上一步操作 (Ctrl+Y)"
          ?disabled=${() => !history.canRedo} @click=${() => actions.travel(false)}>
          ${icon('redo')}<span>重做 (${() => history.redoCount})</span>
        </button>
      </div>
    </header>`
}

function search({ view, actions }) {
  return html`
    <div class="search">
      ${icon('search')}
      <input id="search" autocomplete="off" placeholder="搜索编号、标题或成员"
        aria-label="按编号、标题、负责人或标签搜索"
        .value=${() => view.query}
        @input=${e => { if (!e.isComposing) actions.filter({ query: e.target.value }) }}
        @compositionend=${e => actions.filter({ query: e.target.value })}>
      ${() => view.query ? html`<button class="icon-button" aria-label="清空搜索"
        @click=${() => actions.filter({ query: '', term: '' })}>${icon('close')}</button>` : html`<kbd>/</kbd>`}
    </div>`
}

function statusFilters({ board, view, actions, summary }) {
  return html`
    <section class="filters">
      <div class="group-title">
        <h2>工单状态</h2>
        <button class="text-button" ?disabled=${() => !view.filtered}
          @click=${actions.reset}>重置</button>
      </div>
      ${each(() => ['', ...statuses], value => value, status => html`
        <button class="filter" aria-pressed=${() => view.status === status}
          @click=${() => actions.filter({ status })}>
          ${status ? html`<i class="state-dot" data-state=${status}></i>` : icon('all')}
          ${status || '全部工单'}
          <span>${() => number(status ? summary().counts[status] : board.total)}</span>
        </button>`)}
      <label class="urgent-only">
        <input id="urgent-only" type="checkbox" .checked=${() => view.urgent}
          @change=${e => actions.filter({ urgent: e.target.checked })}>
        仅看紧急 <i class="urgent-flag" aria-hidden="true"></i>
      </label>
    </section>`
}

export function sidebar(ctx) {
  const { actions, view } = ctx
  return html`
    <aside class="sidebar" aria-label="工单筛选与排序">
      <div class="sidebar-main">
        <button id="new" class="button primary" @click=${() => actions.open(0)}>
          ${icon('plus')}新建工单
        </button>
        ${search(ctx)}
        ${statusFilters(ctx)}
        <section class="sorting">
          <h2>排序方式</h2>
          <div class="sort-options">
            <label class="select with-icon">
              ${icon('sort')}
              <select id="sort" aria-label="排序字段" .value=${() => view.sort}
                @change=${e => actions.sort(e.target.value)}>
                <option value="id">按编号</option>
                <option value="priority">按优先级</option>
                <option value="hours">按预计工时</option>
              </select>
              ${icon('chevron')}
            </label>
            <button id="direction" class="button" title="切换排序方向"
              @click=${() => actions.sort(view.sort)}>
              ${() => icon(view.ascending ? 'up' : 'down')}${() => view.ascending ? '升序' : '降序'}
            </button>
          </div>
        </section>
      </div>
      <div class="tools">
        <div><span>搜索工单</span><kbd>/</kbd></div>
        <div><span>撤销上一步</span><kbd>Ctrl</kbd><kbd>Z</kbd></div>
        <div><span>重做上一步</span><kbd>Ctrl</kbd><kbd>Y</kbd></div>
        <button id="fail" class="button" title="模拟事务失败回滚" aria-label="模拟事务失败回滚" @click=${actions.fail}>
          ${icon('test')}<span>模拟事务失败回滚</span>
        </button>
      </div>
    </aside>`
}
