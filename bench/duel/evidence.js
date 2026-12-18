import { html } from '../../trace.js'
import { list } from './model.js'

// Source: docs/verification.md, 2026-12-14. This was a separate run.
export const historical = [
  ['Trace · 当时版本', '4.060', '4.260', '0.325', '7.220', '3.215', '7.50'],
  ['SolidJS 1.9.21', '2.420', '4.175', '0.320', '4.400', '4.155', '93.50'],
  ['SolidJS 2.0.5', '2.420', '7.645', '0.245', '6.265', '4.140', '14.00']
]

export function solid() {
  return html`<section id="solid">
    <div class="controls"><h2>往期对照 · SolidJS</h2><a href="../../docs/verification.md">原始验收记录</a></div>
    <div class="scroll"><table class="wide">
      <thead><tr><th>方案</th><th>挂载</th><th>倒序</th><th>交换两行</th><th>按工时排序</th><th>两两交换</th><th>选中判断 · μs</th></tr></thead>
      <tbody>${list(historical, row => html`<tr><th scope="row">${row[0]}</th>
        ${list(row.slice(1), n => html`<td>${n}</td>`)}</tr>`)}</tbody>
    </table></div>
    <p class="note">2026 年 12 月 14 日 · Chrome 159。前五项为 1,000 行不可变数据，36 轮 DOM 更新中位数，单位 ms。最后一项只测一万个选中判断，每组 20 次取平均，再取 90 组中位数。与本次完整万行页面的测量范围不同。</p>
  </section>`
}

export function evidence(report) {
  return html`<section id="method">
    <div class="controls"><h2>如何复核</h2><a href="../../tests/chromium/vue/README.md">复现命令与脚本</a></div>
    <div class="method">
      <div><h4>相同负载</h4><p>主表各方案限制在相同的性能核，使用相同生成器、列结构和样式。Trace 使用业务键和精准选中，Vue 使用业务键和 v-memo。大列表轮换 24 种顺序，其他场景轮换 6 种顺序。</p></div>
      <div><h4>实际呈现</h4><p>计时从脚本发起操作开始。DOM 写入计到框架刷新完成，呈现时间通过绘制所属帧的编号匹配 Chrome 呈现事件。不会把下一帧的回调当作画面已经呈现。</p></div>
      <div><h4>保留慢帧</h4><p>主表共 ${report.n.toLocaleString('zh-CN')} 个有效计时样本。缺帧重录 ${report.rejected.length} 组。中位数和 P95 分别取升序第 ⌈0.5n⌉ 和第 ⌈0.95n⌉ 个样本。内存、CPU 分开采集。</p></div>
    </div>
    <div class="downloads"><a href="./observations.json" download>下载每轮读数</a>
      <a href="./results.json" download>下载汇总与文件指纹</a>
      <a href="./RESULTS.md" download>下载对比表</a>
      <a href="https://github.com/SLOE-debug/trace/tree/main/tests/chromium/vue" rel="noopener">复测源码</a>
      <a href="../report/">历史渲染报告</a>
      <a href="../../mesh/">联动沙盘</a></div>
    <p class="note">主表已复核 ${report.traces.toLocaleString('zh-CN')} 份 DevTools 记录。逐轮数据 SHA-256 <code>${report.sha256}</code></p>
  </section>`
}
