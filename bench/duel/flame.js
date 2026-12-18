import { html, store } from '../../trace.js'
import { list, names } from './model.js'

// A node stores its frame, inclusive sample count and children sorted by weight.
// Every row shares one scale. Space left after the children belongs to this frame.
function frames(root) {
  const cells = []
  function visit(node, left, depth) {
    const [name, count, children] = node
    const start = left
    const cell = { node, name, count, depth, left, self: count }
    cells.push(cell)
    for (const child of children) {
      visit(child, left, depth + 1)
      left += child[1]
    }
    cell.self -= left - start
  }
  visit(root, 0, 0)
  return cells
}

function chart(root, focus) {
  const cells = frames(root)
  const height = 22 * (Math.max(...cells.map(c => c.depth)) + 1)
  const percent = n => 100 * n / root[1]
  const describe = c => c.name + ' · ' + c.count + ' 个样本（' + percent(c.count).toFixed(1) + '%）· 自身 ' + c.self
  // The readout and chart are local to this zoom level.
  const preview = store({ text: describe(cells[0]) }, '火焰图提示')
  return html`<output>${() => preview.text}</output>
    <div class="flame-scroll">
      <div class="flame-tree" style="height: ${height}px">
        ${list(cells, c => {
          const text = describe(c)
          const show = () => { preview.text = text }
          return html`<button title=${text} aria-label=${text} ?data-leaf=${!c.node[2].length}
            style="left: ${percent(c.left)}%; width: ${percent(c.count)}%; top: ${22 * c.depth}px"
            @focus=${show} @pointerenter=${show} @click=${() => focus(c.node)}>${percent(c.count) < 3 ? '' : c.name}</button>`
        })}
      </div>
    </div>`
}

export function flames(rows, title, label = '查看 CPU 火焰图') {
  let dialog
  const state = store({ engine: '', depth: 0 }, '火焰图 · ' + title)
  const path = []
  function choose(id) {
    path.length = 1
    path[0] = rows.find(r => r.engine === id).hot.tree
    state.depth = 0
    state.engine = id
  }
  function focus(node) {
    if (node === path.at(-1)) return
    path.push(node)
    state.depth++
  }
  function back() {
    path.pop()
    state.depth--
  }
  return html`<button class="show-flame" @click=${() => {
    choose('trace')
    dialog.showModal()
  }}>${label}</button>
  <dialog class="flame" aria-label="CPU 火焰图" ref=${el => { dialog = el }}
    @close=${() => { state.engine = ''; path.length = 0 }}>
    <div class="controls">
      <h2>${title} · CPU 火焰图</h2>
      <button class="button" @click=${() => dialog.close()} autofocus>关闭</button>
    </div>
    <div class="controls">
      <div class="switch" role="group" aria-label="对照方案">
        ${list(rows, row => html`<button aria-pressed=${() => state.engine === row.engine}
          @click=${() => choose(row.engine)}>${names[row.engine]}</button>`)}
      </div>
      <button class="button" ?disabled=${() => !state.depth} @click=${back}>上一级</button>
    </div>
    <p>从上往下是调用层级，宽度是采样占比。点函数可放大该分支，悬停查看文件、行列及自身样本数。仅统计操作期间的采样，含浏览器和计时代码。</p>
    ${() => state.engine ? chart(path[state.depth], focus) : null}
  </dialog>`
}
