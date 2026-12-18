import { each, html, raw, selector } from '../trace.js'
import { code, number, owners } from './tickets.js'
import { icon } from './icons.js'

// The ticket number is fixed for a row's lifetime. Only the list order needs tracking.
const ticketKey = item => raw(item).id
const labels = { id: '编号', priority: '优先级', hours: '工时' }

function heading({ view, actions }, key) {
  return html`
    <th role="columnheader" scope="col" aria-sort=${() => view.sort !== key ? 'none' : view.ascending ? 'ascending' : 'descending'}>
      <button @click=${() => actions.sort(key)} title=${'按' + labels[key] + '排序'}>
        ${labels[key]}${() => view.sort === key ? icon(view.ascending ? 'up' : 'down') : null}
      </button>
    </th>`
}

function row(item, marked, current) {
  const id = item.id, label = code(id)
  const checked = () => !!marked.ids[id]
  const title = () => item.title, status = () => item.status, priority = () => item.priority

  // Line breaks inside tags keep whitespace out of the cloned rows.
  return html`<tr role="row" id=${'ticket-' + id} data-id=${id}
      ?data-current=${() => current(id)} ?data-marked=${checked}><td role="cell" class="check-cell"><input
      type="checkbox" aria-label=${'选择 ' + label} .checked=${checked}></td><td role="cell"
      class="ticket-id">${label}</td><td role="cell"><div class="subject"><button class="ticket-title"
      title=${title} .textContent=${title}></button><span class="ticket-tag"
      .textContent=${() => item.tags[0] ?? ''}></span></div></td><td role="cell"><button class="state chip"
      data-step="status" title="点击切换状态" data-state=${status} .textContent=${status}></button></td><td role="cell"><button
      class="priority chip" data-step="priority" title="点击切换优先级" data-level=${priority}
      .textContent=${priority}></button></td><td role="cell"><span class="person"
      data-shade=${() => owners.indexOf(item.owner) % 4} data-initial=${() => item.owner[0]}
      .textContent=${() => item.owner}></span></td><td role="cell" class="estimate"
      .textContent=${() => String(item.hours)}></td></tr>`
}

function bulk({ view, actions }) {
  return html`
    <div class="bulk" role="toolbar" aria-label="批量操作">
      <button class="icon-button" aria-label="取消选择" @click=${actions.clearSelection}>${icon('close')}</button>
      <strong>已选 ${() => number(view.selection.length)} 条</strong>
      <button class="button" @click=${actions.complete}
        ?disabled=${() => view.selection.every(item => item.status === '已完成')}>
        ${icon('check')}批量标记完成
      </button>
      <button class="button danger" @click=${actions.remove}>${icon('trash')}批量删除</button>
    </div>`
}

function finishFlash({ target, animationName }) {
  if (animationName === 'flash-' + target.dataset.flash) delete target.dataset.flash
}

export function table(ctx) {
  const { view, board, actions } = ctx
  const rows = ctx.viewport?.rows ?? each
  const current = selector(() => view.current)
  const marked = view.marked

  function click(event) {
    const tr = event.target.closest('tr')
    if (!tr) return
    const id = Number(tr.dataset.id)
    if (event.target.closest('.check-cell')) actions.toggle(id, !marked.ids[id])
    else {
      const step = event.target.closest('[data-step]')?.dataset.step
      if (step) actions.advance(id, step)
      else actions.open(id)
    }
  }

  return html`
    <main class="tickets">
      <div class="list-heading">
        <h1>${() => view.status || '全部工单'}</h1>
        <span class="count" id="visible-count">${() => number(view.visible.length)}</span>
        ${() => view.urgent ? html`<span class="filter-tag">仅看紧急</span>` : null}
        <span class="hint">点击状态或优先级即可切换</span>
      </div>
      <div class="table-wrap" tabindex="0" role="region" aria-label="工单列表滚动区">
        <table class="row-grid" role="table" aria-label="工单列表">
          <thead role="rowgroup">
            <tr role="row" aria-rowindex="1">
              <th role="columnheader" class="check-cell">
                <input id="select-all" type="checkbox" aria-label="全选当前列表"
                  .checked=${() => view.allChecked} .indeterminate=${() => view.someChecked}
                  ?disabled=${() => !view.visible.length} @change=${e => actions.toggleAll(e.target.checked)}>
              </th>
              ${heading(ctx, 'id')}
              <th role="columnheader" scope="col">工单标题</th><th role="columnheader" scope="col">状态</th>
              ${heading(ctx, 'priority')}
              <th role="columnheader" scope="col">负责人</th>
              ${heading(ctx, 'hours')}
            </tr>
          </thead>
          <tbody role="rowgroup" @click=${click} @animationend=${finishFlash}
            @animationcancel=${finishFlash}>${rows(() => view.visible, ticketKey, item => row(item, marked, current))}</tbody>
        </table>
        ${() => view.visible.length ? null : html`
          <div class="empty">
            ${icon('empty')}<h2>${() => board.total ? '没有匹配的工单' : '暂无工单'}</h2>
            <button class="button" @click=${() => board.total ? actions.reset() : actions.open(0)}>
              ${() => board.total ? '清空筛选条件' : '新建工单'}
            </button>
          </div>`}
      </div>
      ${() => view.selection.length ? bulk(ctx) : null}
    </main>`
}
