import { html, store } from '../../trace.js'
import { format, list, metrics, names, unit } from './model.js'

function rank(values, q) {
  return values.toSorted((a, b) => a - b)[Math.ceil(q * values.length) - 1]
}

function pairs(rows, metric) {
  const vue = rows.find(row => row.engine === 'vue').series[metric]
  return html`<p class="pairs">${list(rows.filter(r => ['trace', 'native'].includes(r.engine)), row => {
    const values = row.series[metric], ratios = values.map((v, i) => v / vue[i])
    return html`<span>${names[row.engine]} · ${ratios.filter(r => r < 1).length} / ${vue.length} 轮用时较少，同轮耗时比中位数 ${(100 * rank(ratios, .5)).toFixed(1)}%</span>`
  })}</p>
  <p>每轮先除以该轮 Vue 3 耗时，再取中位数。主表末列先分别取分位数再相除，两种算法可能得出不同方向。很小的差值也可能来自计时波动。</p>`
}

function samples(rows, metric) {
  const first = rows[0].series[metric]
  const values = rows.flatMap(r => r.series[metric])
  const min = Math.min(0, ...values), max = Math.max(0, ...values)
  const pct = v => 100 * (v - min) / (max - min || 1)
  const number = v => format(metric, v)
  const indices = first.map((v, i) => i)
  return html`<div class="distribution">
    <h4>${metrics[metric]} · ${unit(metric)}</h4>
    <div class="plot">
      ${list(rows, r => {
        const data = r.series[metric]
        const a = pct(rank(data, .25)), b = pct(rank(data, .75))
        return html`<div class="ruler"><span>${names[r.engine]}</span>
          <div>
            <i class="quartile" style="left: ${a}%; width: ${b - a}%"></i>
            ${list(indices, i => html`<i class="point" style="left: ${pct(data[i])}%; top: ${3 + i % 5 * 4}px"
              title=${'第 ' + (i + 1) + ' 轮 · ' + number(data[i]) + ' ' + unit(metric)}></i>`)}
            <b style="left: ${pct(r[metric])}%"></b>
          </div></div>`
      })}
      <div class="axis"><span>${number(min)}</span><span>${number(max)}</span></div>
    </div>
    <p>每个点是一轮，纵向错开以减少遮挡。浅蓝带从第 25 到第 75 百分位，竖线为中位数。</p>
    ${metric === 'delta' ? null : pairs(rows, metric)}
    <div class="rounds scroll" tabindex="0">
      <table aria-label="每轮实测读数">
        <thead><tr><th>轮次</th>${list(rows, row => html`<th>${names[row.engine]}</th>`)}</tr></thead>
        <tbody>${list(indices, i => html`<tr><th scope="row">${i + 1}</th>
          ${list(rows, row => html`<td>${number(row.series[metric][i])}</td>`)}</tr>`)}</tbody>
      </table>
    </div>
  </div>`
}

export function distribution(rows, state) {
  const view = store({ expanded: false }, '逐轮读数')
  return html`<details class="spread" @toggle=${event => { view.expanded = event.target.open }}>
    <summary>查看 ${rows[0].n} 轮分布与同轮读数</summary>
    ${() => view.expanded ? samples(rows, state.metric) : null}
  </details>`
}
