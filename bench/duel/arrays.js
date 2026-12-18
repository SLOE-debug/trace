import { html } from '../../trace.js'
import { list } from './model.js'

export function arrayTable(report, data) {
  const core = report.sizes.rows.find(row => row.file === 'trace.js')
  if (core.sha256 !== data.hashes.current || data.reference !== report.controls[0].reference)
    throw Error('数组读数与报告的内核版本不一致')
  return html`<section id="arrays">
    <div class="controls">
      <h2>七种数组方法 · 修改第 10,000 项</h2>
      <a href="../pulse/arrays.json" download>下载逐轮记录</a>
    </div>
    <div class="scroll"><table class="wide" aria-label="跨容器写入至文本更新，毫秒">
      <thead><tr><th>方法</th><th>本次中位数 · ms</th><th>上版中位数 · ms</th>
        <th>本次 P95 · ms</th><th>上版 P95 · ms</th></tr></thead>
      <tbody>${list(data.summary, row => html`<tr>
        <th scope="row"><code>${row.method}</code></th>
        <td>${row.current.toFixed(3)}</td><td>${row.previous.toFixed(3)}</td>
        <td>${row.current95.toFixed(3)}</td><td>${row.previous95.toFixed(3)}</td>
      </tr>`)}</tbody>
    </table></div>
    <div class="note">
      <p>同一万个数字由两个容器共享。一个容器把末项改为负数，另一个容器重新计算，页面从 0 变为 1。
        七种方法都读到末尾，不包含对象字段访问和帧呈现。</p>
      <p>本次与上版 ${data.reference.slice(0, 7)} 各跑 ${data.rounds} 轮，轮换方法和版本顺序。
        <a href="https://github.com/SLOE-debug/trace/blob/main/tests/chromium/arrays.mjs">查看复测脚本</a></p>
    </div>
  </section>`
}
