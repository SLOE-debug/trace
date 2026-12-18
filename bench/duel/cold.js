import { html, store } from '../../trace.js'
import { list, options } from './model.js'

const modes = { performance: '限定性能核', default: '系统默认' }
const templates = {
  trace: 'Trace · 本次', previous: 'Trace · 上版', vue: 'Vue 3',
  trace3: 'Trace · 本次', previous3: 'Trace · 上版'
}

export function cold(report) {
  // Both samples target one revision. Reading mode here would subscribe the whole dashboard.
  const reference = report.controls[0].reference
  const mode = new URLSearchParams(location.search).get('schedule') === 'default' ? 'default' : 'performance'
  const state = store({ mode, tail: '' }, '冷挂载对照')
  const run = () => report.controls.find(r => r.scheduling === state.mode)
  const sample = (key, op = 'mount10k') => run().summary.find(s => s.op === op && s.key === key)
  function difference(other, field) {
    const key = field + state.tail
    const delta = sample('trace')[key] - sample(other)[key]
    return delta ? (delta < 0 ? '少用 ' : '多用 ') + Math.abs(delta).toFixed(3) + ' ms' : '用时相同'
  }
  const row = key => {
    function number(field, op = 'mount10k') {
      const value = sample(key, op)[field + state.tail]
      return field === 'dom' || field === 'present' ? value.toFixed(3) : (value / 1e6).toFixed(2)
    }
    const count = () => sample(key).subscriptions
    return html`<tr><th scope="row">${templates[key]}</th>
      <td>${() => number('dom', 'mount1k')}</td><td>${() => number('dom')}</td>
      <td>${() => number('present')}</td><td>${() => number('peak')}</td>
      <td>${() => number('steady')}</td><td>${() => number('idle')}</td>
      <td>${() => count()?.toLocaleString('zh-CN') ?? '—'}</td></tr>`
  }
  return html`<section id="cold">
    <div class="controls"><h2>新页面冷挂载对照</h2>
      ${options(state, 'mode', modes, '处理器调度')}
      ${options(state, 'tail', { '': '中位数', 95: 'P95' }, '冷挂载统计')}
    </div>
    <div class="scroll"><table class="wide" aria-label="新页面冷挂载与内存">
      <thead><tr><th>版本</th><th>千行写入 · ms</th><th>万行写入 · ms</th><th>万行呈现 · ms</th>
        <th>观测峰值 · MB</th><th>挂载后 · MB</th><th>卸载后 · MB</th><th>活跃订阅</th></tr></thead>
      <tbody><tr class="label"><th colspan="8">原对照模板 · 动态标题与选中态</th></tr>
        ${list(['trace', 'previous', 'vue'], row)}
        <tr class="label"><th colspan="8">每行三个动态文本 · 标题、负责人、工时</th></tr>
        ${list(['trace3', 'previous3'], row)}
      </tbody>
    </table></div>
    <div class="note">
      <p class="comparison" aria-live="polite">原对照模板 · 万行${() => state.tail ? ' P95' : '中位数'}。
        本次 Trace 写入 DOM 比上版${() => difference('previous', 'dom')}，比 Vue 3 ${() => difference('vue', 'dom')}。
        到实际呈现比 Vue 3 ${() => difference('vue', 'present')}。</p>
      <p>每种组合轮换 ${() => run().rounds} 轮，每次在新页面上首次挂载。上版为
        <a href=${'https://github.com/SLOE-debug/trace/tree/' + reference}>${reference.slice(0, 7)}</a>。
        本组单独复测，保留慢帧，因缺帧重录 ${() => run().retries} 次。<a href="./cold.json" download>下载逐轮记录</a></p>
      <p>内存按万行挂载、清空和卸载全程的 JS 堆计算。峰值取开发者工具观测到的最大值，挂载后和卸载后均经过垃圾回收。订阅数取万行挂载后读数，仅统计 Trace。</p>
    </div>
  </section>`
}
