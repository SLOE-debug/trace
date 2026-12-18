import { each, html } from '../../trace.js'
import { stress } from './stress.js'
import { budgetLabel, coreBudget, coreSize } from './size-policy.mjs'
import { bytes, engines, heap, kb, list, names, options, scenarios } from './model.js'

const scenariosBySize = {
  'list-clear': '1,000 行 · 清空后再卸载', 'large-clear': '10,000 行 · 清空后再卸载',
  'list-unmount': '1,000 行 · 直接卸载', 'large-unmount': '10,000 行 · 直接卸载'
}
const phases = { baseline: '初始', peak: '观测峰值', steady: '挂载后', settled: '操作后', idle: '卸载后', retained: '比初始多' }

export function memory(state, report) {
  const cases = Object.fromEntries(report.memory.filter(r => r.engine === 'trace').map(({ group, op }) => {
    const id = group + '-' + op
    return [id, scenariosBySize[id] ?? scenarios[op]]
  }))
  const row = engine => report.memory.find(r => r.engine === engine && r.group + '-' + r.op === state.memory)
  const field = (engine, k) => row(engine)[k + state.memTail]
  const maxListeners = Math.max(...report.memory.map(r => r.listenerMax))
  return html`<section id="memory">
    <div class="controls">
      <h2>整页 JS 堆 · MB</h2>
      <select aria-label="内存测量场景" @change=${e => { state.memory = e.target.value }}>
        ${list(Object.keys(cases), k => html`<option value=${k} ?selected=${() => k === state.memory}>${cases[k]}</option>`)}
      </select>
      ${options(state, 'memTail', { '': '中位数', 95: 'P95' }, '内存分位数')}
    </div>
    <div class="scroll"><table class="wide" aria-label="各阶段堆内存">
      <thead><tr><th>方案</th>
        ${list(Object.values(phases), title => html`<th>${title}</th>`)}
        <th>节点增量</th><th>监听增量</th>
      </tr></thead>
      <tbody>${each(() => engines.filter(row), key => key, key => html`<tr>
        <th scope="row">${names[key]}</th>
        ${list(Object.keys(phases), k => html`<td>${() => heap(field(key, k))}</td>`)}
        <td>${() => field(key, 'nodes')}</td><td>${() => field(key, 'listeners')}</td>
      </tr>`)}</tbody>
    </table></div>
    <div class="note">
      <p>独立采集，每项每套方案 ${report.memoryRounds} 轮。峰值取 DevTools 内存计数器和各阶段堆读数的最大值。采样间隔内可能有更高瞬时值。1 MB 为一百万字节。</p>
      <p>本组先强制回收两次再挂载。计时轮不强制回收，堆变化可以为负，也可能超过这里的峰值。各阶段稳定读数都在两次回收后采集。直接卸载组的“操作后”是卸载前的复读值。节点和监听增量比较卸载后与初始值，节点数包含缓存的模板。</p>
      <p>${report.memoryN} 次卸载均已通过旧行弱引用检查。事件监听最多净增 ${maxListeners} 个。框架缓存和已编译脚本可能常驻，仅凭一次读数无法判定泄漏。</p>
    </div>
    ${stress(report.stress)}
  </section>`
}

export function totals(report, engine, key) {
  return report.sizes.rows.filter(row => row.engine === engine).reduce((sum, r) => sum + r[key], 0)
}

function bundle(report, engine) {
  const rows = report.sizes.rows.filter(row => row.engine === engine)
  const labels = ['Vue 运行时', 'Pinia', 'Vue Router']
  const sum = key => totals(report, engine, key)
  return html`<div class="bundle">
    <h3>${engine === 'vue' ? 'Vue 3 + Pinia + Vue Router' : 'Trace + 5 个插件'}</h3>
    <div class="scroll">
      <table>
        <thead><tr><th>模块</th><th>原文件 gzip</th><th>统一压缩后 gzip</th></tr></thead>
        <tbody>${list(rows, row => html`<tr>
          <th scope="row" title=${row.file}>${engine === 'trace' ? row.file.split('/').at(-1) : labels[rows.indexOf(row)]}</th>
          <td>${bytes(row.gzip)}</td><td>${bytes(row.minGzip)}</td>
        </tr>`)}</tbody>
        <tfoot><tr><th scope="row">合计</th><td>${kb(sum('gzip'))}</td><td>${kb(sum('minGzip'))}</td></tr></tfoot>
      </table>
    </div>
  </div>`
}

export function packages(report) {
  const v = report.versions
  const core = report.sizes.rows.find(row => row.file === 'trace.js').minGzip
  const { label, margin } = coreSize(core)
  return html`<section id="packages">
    <div class="controls"><h2>模块体积</h2><strong>内核 ${label}</strong><span>Terser ${v.terser} · gzip 9</span></div>
    <p class="explain">内核压缩后再 gzip 为 ${bytes(core)}，预算 ${budgetLabel}（${bytes(coreBudget)}），${margin}。KB 按 1,024 B 换算，保留一位小数。</p>
    <div class="bundles">${bundle(report, 'trace')}${bundle(report, 'vue')}</div>
    <div class="note">
      <p>原文件是可读的 Trace 源码和 Vue 官方生产文件。统一压缩后分别 gzip 相加，Trace 共 ${bytes(totals(report, 'trace', 'minGzip'))}，Vue 组合共 ${bytes(totals(report, 'vue', 'minGzip'))}。1 KiB 为 1,024 字节。</p>
      <p>Vue ${v.vue} 的运行时自带双向绑定。Pinia ${v.pinia} 管理状态，Vue Router ${v['vue-router']} 提供路由。Vue 模板在测试目录离线编译，浏览器无需加载编译器。</p>
      <p>Trace 按文件拆出绑定、乐观同步、存储、路由、表单。两套组合功能有差别，未为 Vue 额外计入持久化或异步库。各方案在计时前加载模块，路由没有参与速度测试。</p>
    </div>
  </section>`
}
