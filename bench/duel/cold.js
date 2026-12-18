import { html, store } from '../../trace.js'
import { list, options } from './model.js'
import { flames } from './flame.js'
import { samples } from './distribution.js'

const modes = { performance: '限定性能核', default: '系统默认' }
const templates = {
  trace: 'Trace · 本次', previous: 'Trace · 上版', vue: 'Vue 3',
  trace4: 'Trace · 本次', previous4: 'Trace · 上版', vue4: 'Vue 3',
  property: 'Trace · 本次', previousProperty: 'Trace · 上版'
}

export function cold(report) {
  // Both samples target one revision. Reading mode here would subscribe the whole dashboard.
  const reference = report.controls[0].reference
  const mode = new URLSearchParams(location.search).get('schedule') === 'default' ? 'default' : 'performance'
  const state = store({ mode, tail: '', open: false, op: 'mount10k', metric: 'dom' }, '冷挂载对照')
  const run = () => report.controls.find(r => r.scheduling === state.mode)
  const sample = (key, op = 'mount10k') => run().summary.find(s => s.op === op && s.key === key)
  function difference(other, field, current = 'trace') {
    const key = field + state.tail
    const delta = sample(current)[key] - sample(other)[key]
    return delta ? (delta < 0 ? '少用 ' : '多用 ') + Math.abs(delta).toFixed(3) + ' ms' : '用时相同'
  }
  function wins(key, other, op = 'mount10k') {
    const baseline = sample(other, op).series.dom
    const faster = sample(key, op).series.dom.filter((ms, i) => ms < baseline[i]).length
    return faster + ' / ' + baseline.length
  }
  function fourSamples() {
    const rows = ['trace', 'vue'].map(engine => ({ ...sample(engine + '4', state.op), engine }))
    return samples(rows, state.metric)
  }
  function profile(op, label) {
    return flames(report.fourProfiles.filter(row => row.op === op), '四列全动态 · ' + label, label)
  }
  const row = key => {
    function number(field, op = 'mount10k') {
      const value = sample(key, op)[field + state.tail]
      return field === 'dom' || field === 'present' ? value.toFixed(3) : (value / 1e6).toFixed(2)
    }
    const update = key.endsWith('4') ? 'update4' : 'update'
    const count = () => sample(key).subscriptions
    return html`<tr><th scope="row">${templates[key]}</th>
      <td>${() => number('dom', 'mount1k')}</td><td>${() => number('dom')}</td>
      <td>${() => number('present')}</td>
      <td>${() => number('dom', update)}</td><td>${() => number('present', update)}</td>
      <td>${() => number('peak')}</td>
      <td>${() => number('steady')}</td><td>${() => number('idle')}</td>
      <td>${() => count()?.toLocaleString('zh-CN') ?? '—'}</td></tr>`
  }
  return html`<section id="cold">
    <div class="controls"><h2>普通插值与四列动态文本对照</h2>
      ${options(state, 'mode', modes, '处理器调度')}
      ${options(state, 'tail', { '': '中位数', 95: 'P95' }, '冷挂载统计')}
    </div>
    <div class="scroll"><table class="wide" aria-label="新页面挂载、定点更新与内存">
      <thead><tr><th>版本</th><th>千行写入 · ms</th><th>万行写入 · ms</th><th>万行呈现 · ms</th>
        <th>更新写入 · ms</th><th>更新呈现 · ms</th>
        <th>观测峰值 · MB</th><th>挂载后 · MB</th><th>卸载后 · MB</th><th>活跃订阅</th></tr></thead>
      <tbody><tr class="label"><th colspan="10">默认模板 · 普通文本插值 · 更新 100 个标题</th></tr>
        ${list(['trace', 'previous', 'vue'], row)}
        <tr class="label"><th colspan="10">四列全动态 · 工单号、标题、负责人、工时 · 更新 400 个单元格</th></tr>
        ${list(['trace4', 'previous4', 'vue4'], row)}
        <tr class="label"><th colspan="10">单独对照 · .textContent 属性写入 · 更新 100 个标题</th></tr>
        ${list(['property', 'previousProperty'], row)}
      </tbody>
    </table></div>
    <div class="profile-group">
      <strong>四列全动态 · CPU 火焰图</strong>
      ${profile('four1k', '挂载千行')}${profile('four10k', '挂载万行')}${profile('update4', '更新 400 个单元格')}
    </div>
    <div class="note">
      <p>火焰图来自限定性能核下的独立采样。切换调度会更新表格与逐轮对照，切换分位数只影响汇总值。</p>
      <p class="comparison" aria-live="polite">默认模板 · 万行${() => state.tail ? ' P95' : '中位数'}。
        本次 Trace 写入 DOM 比上版${() => difference('previous', 'dom')}，比 Vue 3 ${() => difference('vue', 'dom')}。
        到实际呈现比 Vue 3 ${() => difference('vue', 'present')}。</p>
      <p>四列全动态时，万行写入比 Vue 3 ${() => difference('vue4', 'dom', 'trace4')}。
        同版单标题的普通插值比直接写属性${() => difference('property', 'dom')}。</p>
      <p class="paired">按轮次比较 DOM 写入。普通标题比属性写入快 ${() => wins('trace', 'property')} 轮。
        四列全动态时，Trace 挂载万行比 Vue 3 快 ${() => wins('trace4', 'vue4')} 轮，更新 400 格快 ${() => wins('trace4', 'vue4', 'update4')} 轮。</p>
      <p>更新测试在千行中每隔 10 行修改一行。工单号可编辑，行键固定。计时结束后逐行核对文字和节点身份。</p>
      <p>每种组合轮换 ${() => run().rounds} 轮，每次在新页面上首次挂载。上版为
        <a href=${'https://github.com/SLOE-debug/trace/tree/' + reference}>${reference.slice(0, 7)}</a>。
        本组单独复测，保留慢帧，因缺帧重录 ${() => run().retries} 次。<a href="./cold.json" download>下载逐轮记录</a></p>
      <p>内存按万行挂载、清空和卸载全程的 JS 堆计算。峰值取开发者工具观测到的最大值，挂载后和卸载后均经过垃圾回收。订阅数取万行挂载后读数，仅统计 Trace。</p>
      <details class="cold-pairs" @toggle=${event => { state.open = event.target.open }}>
        <summary>查看四列全动态的逐轮对照</summary>
        <div class="controls">
          ${options(state, 'op', { mount1k: '挂载千行', mount10k: '挂载万行', update4: '更新 400 格' }, '四列操作')}
          ${options(state, 'metric', { dom: 'DOM 写入', present: '实际呈现' }, '四列指标')}
        </div>
        ${() => state.open ? fourSamples() : null}
      </details>
    </div>
  </section>`
}
