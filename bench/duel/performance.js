import { html } from '../../trace.js'
import { distribution } from './distribution.js'
import { flames } from './flame.js'
import { descriptions, engines, format, legend, list, metrics, names, options, phases, read, scenarios, unit } from './model.js'

const byOp = (report, op) => report.summary.filter(row => row.op === op)

function relative(rows, field) {
  const a = read(rows, 'trace', field), b = read(rows, 'vue', field)
  if (!b || field.startsWith('delta')) return '—'
  return (a / b * 100).toFixed(1) + '%'
}

function operation(state, report, op) {
  const rows = byOp(report, op)
  const key = () => state.metric + state.tail
  return html`<tr class="case" ?data-open=${() => state.op === op}
    @click=${() => {
      state.op = op
      if (matchMedia('(max-width: 1060px)').matches) document.querySelector('#detail').scrollIntoView({ block: 'nearest' })
    }}>
    <th scope="row"><button aria-pressed=${() => state.op === op}
      aria-controls="detail">${scenarios[op]}</button></th>
    ${list(engines, id => html`<td>${rows.some(r => r.engine === id) ?
      () => format(state.metric, read(rows, id, key())) : '—'}</td>`)}
    <td>${() => relative(rows, key())}</td>
  </tr>`
}

function groups(state, report) {
  const all = Object.keys(scenarios)
  const group = (title, items) => html`<tbody>
    <tr class="label"><th colspan="6" scope="rowgroup">${title}</th></tr>
    ${list(items, op => operation(state, report, op))}
  </tbody>`
  return html`<div class="scroll">
    <table id="cases" aria-label="操作耗时和堆变化对照">
      <thead><tr><th>操作 · ${() => unit(state.metric)}</th>
        ${list(engines, k => html`<th>${names[k]}</th>`)}
        <th>Trace / Vue</th>
      </tr></thead>
      ${group('大列表', all.slice(0, 10))}
      ${group('关联数据与双向绑定', all.slice(10))}
    </table>
  </div>`
}

function bars(state, rows) {
  const ids = rows.map(r => r.engine)
  const value = id => read(rows, id, state.metric + state.tail)
  const width = id => {
    const max = Math.max(...ids.map(id => Math.abs(value(id))))
    return max ? 100 * Math.abs(value(id)) / max : 0
  }
  return html`<div class="bars">
    ${list(ids, id => html`<div class="bar-line" data-engine=${id}>
      <span>${names[id]}</span>
      <div class="track"><i style="width: ${() => width(id)}%"></i></div>
      <b>${() => format(state.metric, value(id)) + ' ' + unit(state.metric)}</b>
    </div>`)}
  </div>`
}

function cpu(rows, id) {
  const { n: rounds, gcRounds, hot: { n, top, stack } } = rows.find(r => r.engine === id)
  return html`<details>
    <summary>${names[id]} CPU 采样 · ${n} 个样本</summary>
    <p>计时的 ${rounds} 轮中，${gcRounds} 轮的 DOM 写入期间记录到主线程垃圾回收。</p>
    <p>CPU 另行采集，只统计操作标记之间的采样点。次数包含浏览器内部调用与打标，不能直接换算成毫秒。</p>
    <ul class="hot">${list(top, item => html`<li><code>${item[0]}</code><span>${item[1]}</span></li>`)}</ul>
    <p>最常出现的调用路径 · ${stack[1]} 次</p>
    <code>${stack[0]}</code>
  </details>`
}

function detail(state, report) {
  const rows = byOp(report, state.op)
  const ids = rows.map(row => row.engine)
  const typing = state.op === 'input'
  return html`<div class="inside">
    <h3>${scenarios[state.op]}</h3>
    <p>${descriptions[state.op]}</p>
    ${bars(state, rows)}
    <h4>渲染管线 · ${() => state.tail ? 'P95' : '中位数'} · ms</h4>
    <div class="scroll"><table aria-label="渲染阶段耗时">
      <thead>${legend(ids)}</thead>
      <tbody>${list(Object.keys(phases), field => html`<tr>
        <th scope="row">${phases[field]}</th>
        ${list(ids, id => html`<td>${() => read(rows, id, field + state.tail).toFixed(3)}</td>`)}
      </tr>`)}
      ${typing ? html`<tr><th scope="row">单次输入</th>${list(ids, id =>
        html`<td>${() => read(rows, id, 'typing')['input' + state.tail].toFixed(3)}</td>`)}</tr>` : null}
      </tbody>
    </table></div>
    <p>各项单独取分位数，阶段可能重叠，请勿相加。${typing ? '单次输入计到 DOM 写完。' : ''}</p>
    ${distribution(rows, state)}
    ${flames(rows, scenarios[state.op])}
    ${list(ids, id => cpu(rows, id))}
  </div>`
}

export function performanceTable(state, report) {
  return html`<section id="results">
    <div class="controls">
      <h2>同机对照</h2>
      ${options(state, 'metric', metrics, '计量指标')}
      ${options(state, 'tail', { '': '中位数', 95: 'P95' }, '分位数')}
    </div>
    <p class="explain">Trace 默认使用 html 模板。“原生行”用同一套 each 和 selector，手写四列 DOM，仅用于大列表。两种写法都挂载全部行。</p>
    <div class="compare">
      <div class="measurements">
        ${groups(state, report)}
        <p class="note">${() => state.metric === 'delta'
          ? '堆变化取 DOM 写完与操作前的差值。负数表示期间可能发生回收，条形长度按绝对值显示。'
          : '数值越小越快。末列是 Trace 模板耗时除以 Vue 3 耗时，低于 100% 表示模板用时更少。'}
          选择一行可查看渲染阶段和 CPU 采样。</p>
      </div>
      <aside id="detail" aria-live="polite">${() => detail(state, report)}</aside>
    </div>
  </section>`
}
