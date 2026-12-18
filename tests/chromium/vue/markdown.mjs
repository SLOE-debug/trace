// Build the downloadable table from precisely the same data as the comparison page.
import { names, scenarios, engines, heap, bytes } from '../../../bench/duel/model.js'
import { historical } from '../../../bench/duel/evidence.js'
import { budgetLabel, coreBudget, coreSize } from '../../../bench/duel/size-policy.mjs'

const number = value => value.toLocaleString('zh-CN')
const ms = value => value.toFixed(3)
const modes = { default: '系统默认', performance: '限定性能核' }
const versions = {
  trace: 'Trace · 普通插值', previous: '上版 Trace · 普通插值', vue: 'Vue 3 · 标题',
  trace4: 'Trace · 四列全动态', previous4: '上版 Trace · 四列全动态', vue4: 'Vue 3 · 四列全动态',
  property: 'Trace · 属性对照', previousProperty: '上版 Trace · 属性对照'
}

export function markdown(report) {
  const out = []
  const section = (...lines) => out.push(...lines, '')
  function table(header, rows) {
    const line = cells => '| ' + cells.join(' | ') + ' |'
    section(line(header), line(header.map((_, i) => i ? '---:' : '---')), ...rows.map(line))
  }

  const operations = Object.keys(scenarios)
  const row = (op, engine = 'trace') => report.summary.find(r => r.engine === engine && r.op === op)
  const large = engine => report.memory.find(r => r.engine === engine && r.group === 'large' && r.op === 'clear')
  const pairs = (r, field, format = ms) => format(r[field]) + ' / ' + format(r[field + '95'])
  const lower = field => operations.filter(op => row(op)[field] < row(op, 'vue')[field])
  const slower = operations.filter(op => row(op).dom > row(op, 'vue').dom)
  const tied = operations.filter(op => row(op).dom === row(op, 'vue').dom)
  const list = ids => ids.map(id => scenarios[id]).join('、') || '无'
  const total = (id, field) => report.sizes.rows.filter(r => r.engine === id).reduce((n, r) => n + r[field], 0)
  const core = report.sizes.rows.find(r => r.file === 'trace.js').minGzip
  const size = coreSize(core)
  const ticks = op => row(op).series.dom.filter((value, i) => value < row(op, 'vue').series.dom[i]).length

  const slowerTail = operations.filter(op => row(op).dom95 > row(op, 'vue').dom95)
  const closest = operations.toSorted((a, b) => ticks(a) - ticks(b)).slice(0, 3)
  const nearFrame = operations.filter(op => Math.abs(row(op).present - row(op, 'vue').present) < 1)

  function overview(field) {
    const extra = field === 'dom'
    const header = ['操作', ...engines.map(id => names[id])]
    if (extra) header.push('同轮 Trace 更快的次数')
    table(header, operations.map(op => {
      const values = engines.map(id => row(op, id) ? pairs(row(op, id), field) : '—')
      if (extra) values.push(ticks(op) + ' / ' + report.rounds)
      return [scenarios[op], ...values]
    }))
  }

  section('# Trace 与 Vue 3 的 15 项同机对照', '',
    '[交互报告与火焰图](https://sloe-debug.github.io/trace/bench/duel/) · [复现脚本](../../tests/chromium/vue/README.md) · [主表逐轮读数](observations.json) · [新旧版对照](cold.json) · [汇总](results.json) · [联动沙盘](https://sloe-debug.github.io/trace/mesh/)')
  section(`${report.at.slice(0, 10)} 在 Windows 11、i5-13600K 上使用独立无头 Chrome ${report.chrome}，视口 1440 × 900。主表所有方案均使用 6 个性能核的 12 个逻辑处理器。另列系统默认调度的同期新旧版测试。`)
  section(`Vue ${report.versions.vue} 使用官方生产运行时和同版本预编译模板，列表使用 v-memo。Pinia ${report.versions.pinia} 使用独立状态容器。Trace 主列使用默认 html 模板，另列手写原生行。各方案完整挂载所有行，使用相同数据、样式和数字主键。`)
  section('## 先看结果')
  section(`- 默认模板在 ${operations.length} 项里有 **${lower('dom').length} 项** DOM 写入中位数低于 Vue。${slower.length ? 'Trace 较慢的项目为' + list(slower) + '。' : ''}${tied.length ? '耗时相同的项目为' + list(tied) + '。' : ''}`,
    `- 按 DOM 写入 P95 看，Trace 有 ${lower('dom95').length} 项低于 Vue。${slowerTail.length ? 'Trace 较慢的项目为' + list(slowerTail) + '。' : ''}`,
    `- 逐轮对比时，Trace 写入更快次数最少的三项为${closest.map(id => scenarios[id] + '（' + ticks(id) + '/' + report.rounds + '）').join('、')}。`,
    `- 从操作到实际呈现，有 ${lower('present').length} 项中位数低于 Vue。两者有 ${nearFrame.length} 项相差不到 1 ms。千行倒序的呈现时间分别为 ${ms(row('reverse').present)} ms 和 ${ms(row('reverse', 'vue').present)} ms。`,
    `- 万行挂载、清空和卸载全程的 JS 堆观测峰值中位数为 Trace **${heap(large('trace').peak)} MB**、Vue **${heap(large('vue').peak)} MB**。`)
  section('### 默认模板的目标核对')
  table(['指标', '目标', 'Trace', 'Vue 3', 'Trace 达标'], [
    ...[['mount1k', 8.5], ['mount10k', 50]].map(([op, goal]) =>
      [scenarios[op] + ' · DOM 中位数', '< ' + goal + ' ms', ms(row(op).dom) + ' ms',
        ms(row(op, 'vue').dom) + ' ms', row(op).dom < goal ? '是' : '否']),
    ['万行观测峰值 · 中位数', '< 18 MB', heap(large('trace').peak) + ' MB', heap(large('vue').peak) + ' MB',
      large('trace').peak < 18e6 ? '是' : '否'],
    ['内核压缩后 gzip', `≤ ${budgetLabel}（${bytes(coreBudget)}）`, `${size.label}（${bytes(core)}）`, '—', size.fits ? '是' : '否']
  ])
  section('### 同机新旧版对照')
  const ref = report.controls[0].reference
  section(`[上版 ${ref.slice(0, 7)}](https://github.com/SLOE-debug/trace/tree/${ref})、本次内核和 Vue 轮换运行。各组都在新页面中首次挂载，从生成数据开始计时。每个单元格为 **中位数 / P95**。这组读数独立于主表。调度不同的结果分开看。`)
  section('主表直接运行 [普通标题插值与选中态](https://github.com/SLOE-debug/trace/blob/main/tests/chromium/vue/trace-view.js)。四列全动态组的工单号、标题、负责人和工时都可改，工单号与固定行键分开。Vue 的 v-memo 包含所有可变字段和选中态。只有单列属性对照使用 .textContent。')
  section('更新操作在千行中每隔 10 行修改一次，共改 100 个标题或 400 个单元格。计时结束后核对每一行的四个值、顺序、选中态和原始节点身份。峰值为万行操作全程观测值。')
  for (const { scheduling, summary, rounds, retries } of report.controls) {
    section(`#### ${modes[scheduling]} · 每组 ${rounds} 轮 · 缺帧重录 ${retries} 次`)
    function wins(a, b, op) {
      const times = key => summary.find(s => s.key === key && s.op === op).series.dom
      const other = times(b)
      return times(a).filter((ms, i) => ms < other[i]).length + '/' + rounds
    }
    section(`按同轮 DOM 写入时间逐对比较。万行普通标题比同版属性写入快 ${wins('trace', 'property', 'mount10k')} 轮。四列全动态时，Trace 挂载万行比 Vue 快 ${wins('trace4', 'vue4', 'mount10k')} 轮，更新 400 格快 ${wins('trace4', 'vue4', 'update4')} 轮。分开取中位数和逐轮比较可能得出不同的排序。`)
    table(['方案', '千行写入 · ms', '万行写入 · ms', '万行呈现 · ms', '更新写入 · ms', '更新呈现 · ms', '万行写入期回收 · ms', '观测峰值 · MB', '挂载后 · MB', '万行订阅'], Object.entries(versions).map(([key, label]) => {
      const sample = op => summary.find(s => s.key === key && s.op === op)
      const r = sample('mount10k'), update = sample(key.endsWith('4') ? 'update4' : 'update')
      return [label, pairs(sample('mount1k'), 'dom'), pairs(r, 'dom'), pairs(r, 'present'),
        pairs(update, 'dom'), pairs(update, 'present'), pairs(r, 'gc'), pairs(r, 'peak', heap), pairs(r, 'steady', heap), r.subscriptions == null ? '—' : number(r.subscriptions)]
    }))
  }
  section('## DOM 写入')
  section(`每格为 **中位数 / P95**，单位 ms。每项 ${report.rounds} 轮，共 ${number(report.n)} 次有效操作，因缺帧重录 ${report.rejected.length} 组。最后一列逐轮比较 Trace 默认模板与 Vue 3。两个方案耗时接近时，可结合逐轮胜次和散点图判断。横线表示未测该组合。`)
  overview('dom')
  section('## 从开始操作到 Chrome 呈现')
  section('按绘制所在帧的编号匹配 AnimationFrame::Presentation，单位 ms。另记帧回调和绘制结束时间。校验在计时后逐行执行，检查节点身份、内容、次序和表单状态。')
  overview('present')
  section('## 万行挂载的主线程回收')
  section('按同一渲染主线程上的 MinorGC 和 MajorGC 事件与写入窗口的交集计算，合并重叠时间。没有记录到回收的轮次也计入分位数。下表的回收时间已经包含在 DOM 写入内。')
  table(['方案', '出现回收的轮次', '回收重叠时间 · 中位数 / P95（ms）'], engines.map(engine => {
    const r = row('mount10k', engine)
    return [names[engine], r.gcRounds + ' / ' + r.n, pairs(r, 'gc')]
  }))
  section('## CPU 采样')
  section('按操作时间窗提取 DevTools CPU 记录。下表列出 Trace 默认模板的高频函数。采样数受调度影响，不能直接换算成毫秒。交互报告中可点开各场景的完整调用栈。')
  const selected = new Set(['mount1k', 'mount10k', ...slower, ...tied, ...slowerTail, ...closest])
  table(['操作', '总样本', '自身命中最多的五项及样本数'], [...selected].map(op => {
    const { n, top } = row(op).hot
    return [scenarios[op], n, top.map(([name, count]) => name + ' × ' + count).join('、')]
  }))
  const fourTitles = { four1k: '挂载千行', four10k: '挂载万行', update4: '更新 400 格' }
  table(['四列全动态', '方案', '总样本', '自身命中最多的五项及样本数'], report.fourProfiles.map(({ op, engine, hot }) =>
    [fourTitles[op], engine === 'trace' ? 'Trace' : 'Vue 3', hot.n,
      hot.top.map(([name, count]) => name + ' × ' + count).join('、')]))
  section('模板第一次解析后只执行相对节点移动与绑定指令。文本和属性由同一观察者更新，有子视图或清理动作的槽位单独保留作用域。数组迭代记录一个顺序依赖，直接按下标读取仍逐项追踪。空列表的首批行经 DocumentFragment 一次插入。')
  section('## 整页 JS 堆')
  section(`内存每组 ${report.memoryRounds} 轮，单位 MB，每 MB 为一百万字节。峰值为 **中位数 / P95**，其他列为两次强制回收后的中位数。峰值来自 DevTools 计数器和各阶段读数，可能漏掉采样间的瞬时峰值，未包含浏览器全部进程和 GPU。`)
  section(`计时轮没有强制回收。万行写入前后的堆变化中位数为 Trace ${heap(row('mount10k').delta)} MB、Vue ${heap(row('mount10k', 'vue').delta)} MB。独立内存轮先强制回收两次再挂载。两种运行的堆起点和回收时机不同，分别报告。`)
  table(['场景', '方案', '初始', '观测峰值', '挂载后', '操作后', '卸载后'],
    report.memory.filter(r => r.op !== 'unmount').map(r => [
      r.op === 'clear' ? (r.group === 'large' ? '清空 10,000 行' : '清空 1,000 行') : scenarios[r.op],
      names[r.engine], heap(r.baseline), pairs(r, 'peak', heap), heap(r.steady), heap(r.settled), heap(r.idle)
    ]))
  const sum = key => number(report.stress.reduce((n, r) => n + r[key], 0))
  const detached = report.stress.flatMap(r => r.detached)
  const templates = detached.filter(node => node.type === 'TEMPLATE').length
  const max = Math.max(...report.memory.map(r => r.listenerMax))
  section(`独立内存轮次共 ${number(report.memoryN)} 次卸载，旧行弱引用检查均通过，监听数相对基线的最大增量为 ${max}。另在同一页面进行 ${report.stress.length} 组重复挂载，每组 ${report.stress[0].n} 轮。合计检查 ${sum('watched')} 个元素，回收后仍可达 ${sum('held')} 个，各组末轮的分离树共 ${detached.length} 棵，其中 ${templates} 棵的根为 TEMPLATE。Trace 的模板缓存计入节点总量。结果仅覆盖这些操作。`)
  section('## 包体与能力')
  table(['方案', '文件', '原文件 gzip', '统一压缩后 gzip'], report.sizes.rows.map(r => [
    r.engine === 'trace' ? 'Trace' : 'Vue 组合', r.file.split('/').at(-1), bytes(r.gzip), bytes(r.minGzip)
  ]))
  section(`各模块分别做 Terser 模块压缩和 gzip 级别 9。Trace 加 5 个插件合计 **${bytes(total('trace', 'minGzip'))}**，Vue 运行时加 Pinia 和 Vue Router 合计 **${bytes(total('vue', 'minGzip'))}**。直接给托管文件做 gzip 分别为 **${bytes(total('trace', 'gzip'))}** 和 **${bytes(total('vue', 'gzip'))}**。内核 **${size.label}**（${bytes(core)}），预算 ${budgetLabel}，${size.margin}。KB 按 1,024 B 换算，保留一位小数。`)
  section('Trace 的绑定、异步回滚、本地存储、路由和表单可以单独导入。Vue 运行时包含 v-model，Pinia 提供状态管理，Vue Router 提供路由。两套功能范围不同，Vue 侧未加第三方持久化、校验或网络库。路由只参与体积测量。')
  section('## 往期 SolidJS 对照')
  section('2026 年 12 月 14 日的独立测量保留在[原验收记录](../../docs/verification.md)。前五项为 1,000 行不可变数据的 DOM 更新中位数，单位 ms。选中一列只测一万个判断，单位 μs，与上面真实万行列表切换的范围不同。')
  table(['方案', '挂载', '倒序', '交换两行', '按工时排序', '两两交换', '选中判断（μs）'], historical)
  return out.join('\n')
}
