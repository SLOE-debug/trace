import { boundary, html, mount, store } from '../../trace.js'
import { performanceTable } from './performance.js'
import { cold } from './cold.js'
import { arrayTable } from './arrays.js'
import { evidence, solid } from './evidence.js'
import { memory, packages, totals } from './resources.js'
import { kb, read } from './model.js'

function heading(report) {
  const values = op => report.summary.filter(row => row.op === op)
  function card(title, op) {
    const rows = values(op), ms = id => read(rows, id, 'dom').toFixed(3) + ' ms'
    return html`<article><h3>${title}</h3><strong><span>Trace</span>${ms('trace')}</strong><p>Vue 3 · ${ms('vue')}</p></article>`
  }
  return html`<div class="heading">
    <div><h1>Trace 与 Vue 3 实测</h1>
      <p>${report.at.slice(0, 10)} · Chrome ${report.chrome} · Windows 性能核 · 1440 × 900 · 每项 ${report.rounds} 轮</p></div>
    <nav aria-label="报告目录">
      <a href="#cold">冷挂载</a><a href="#arrays">数组</a><a href="#memory">内存</a><a href="#packages">体积</a>
      <a href="#solid">SolidJS</a><a href="#method">复核</a>
    </nav>
  </div>
  <div class="highlights">
    ${card('万行选中 · DOM 写入中位数', 'select')}
    ${card('万行挂载 · DOM 写入中位数', 'mount10k')}
    <article><h3>全套模块 · 压缩后 gzip</h3>
      <strong><span>Trace</span>${kb(totals(report, 'trace', 'minGzip'))}</strong>
      <p>Vue + Pinia + Router · ${kb(totals(report, 'vue', 'minGzip'))}</p>
    </article>
  </div>`
}

function dashboard(report, arrays) {
  const state = store({ op: 'select', metric: 'dom', tail: '', memory: 'large-clear', memTail: '' }, '对照报告')
  return html`${heading(report)}
    ${performanceTable(state, report)}
    ${cold(report)}
    ${boundary(() => arrayTable(report, arrays), e => html`<p role="alert">数组实测数据加载失败 · ${e.message}</p>`)}
    ${memory(state, report)}
    ${packages(report)}
    ${solid()}
    ${evidence(report)}`
}

async function load(url) {
  const response = await fetch(url)
  if (!response.ok) throw Error('HTTP ' + response.status)
  return response.json()
}
const main = document.querySelector('main')
try {
  const [report, arrays] = await Promise.all([load('./results.json'), load('../pulse/arrays.json')])
  mount(main, () => boundary(() => dashboard(report, arrays), e => '报告显示失败 · ' + e.message))
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
} catch (e) {
  main.textContent = '实测数据加载失败，请刷新重试。' + e.message
} finally {
  main.removeAttribute('aria-busy')
}
