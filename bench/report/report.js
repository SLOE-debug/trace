import data from './data.json' with { type: 'json' }

const $ = id => document.getElementById(id)
const number = n => n.toLocaleString('zh-CN')
const engines = ['trace', 'solid1', 'solid2']
const methods = [
  '按编号跟随数据移动，检查每一行的节点身份。',
  '同一位置复用节点，检查数据是否更新到对应位置。',
  '对全部数据排序，只挂载首窗 25 行。'
]

function choices(id, select) {
  const buttons = [...$(id).querySelectorAll('button')]
  buttons.forEach((button, index) => button.addEventListener('click', () => {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b === button)))
    select(index)
  }))
}

function row(id, fields) {
  const tr = $(id).insertRow()
  for (const value of fields) tr.insertCell().textContent = value
  return tr
}

function chart(samples, sessions, name) {
  const plot = document.createElement('div')
  plot.className = 'bars'
  plot.setAttribute('role', 'img')
  const slow = samples.filter(x => x > 30).length
  plot.setAttribute('aria-label', `${samples.length} 次${name}中有 ${slow} 次超过 30 毫秒`)
  samples.forEach((ms, i) => {
    const bar = document.createElement('span')
    const n = samples.length / sessions
    bar.title = `第 ${Math.floor(i / n) + 1} 轮 · 第 ${i % n + 1} 次 · ${ms.toFixed(3)} ms`
    if (i && i % n === 0) bar.classList.add('session')
    if (ms > 30) bar.classList.add('late')
    bar.style.height = Math.min(ms / 75, 1) * 100 + '%'
    plot.append(bar)
  })
  return plot
}

function stat(id, value, unit) {
  const suffix = document.createElement('small')
  suffix.textContent = unit
  $(id).replaceChildren(String(value), suffix)
}

let browser = 0, mode = 0, timing = 0

function beforeAfter({ version, paired }) {
  const names = {
    'before-board': '工作台 · 改动前', 'after-board': '工作台 · 改动后',
    'before-bench': '跑分页 · 改动前', 'after-bench': '跑分页 · 改动后'
  }
  $('paired').replaceChildren()
  for (const [key, name] of Object.entries(names)) {
    const r = paired[key]
    row('paired', [name, ...[r.dom, r.layout, r.paintEnd, r.present, r.present95].map(n => n.toFixed(2))])
  }
  $('paired-version').textContent = `浏览器版本 ${version}`
  $('paired-note').textContent = `分别交替加载新旧版本，每组计 ${paired['after-board'].n} 次，单位为毫秒。只测已挂载的 1,000 个原节点倒序。布局耗时为该阶段独立用时，其余列从操作开始计时。此组独立于上方工作台排序。`
}

function phases() {
  const { sessions, results } = data.profiles[browser]
  const stage = timing ? '绘制' : '呈现'
  const metric = timing ? 'paints' : 'frames'
  const tail = timing ? 'paintEnd95' : 'present95'
  $('series').textContent = `逐次${stage} · ${sessions} 轮 × ${results['bench-reverse'].n / sessions} 次`
  $('tail').textContent = stage + ' P95'
  $('summary').textContent = `短柱表示每次${stage}用时，虚线为 30 ms，超时标红。悬停可看原始耗时。各阶段从同一起点计时，单位为毫秒。除 P95 外均为中位数，95% 的读数不超过 P95。最后一行来自独立跑分页，固定全量挂载，不计入上方汇总。`
  const prefix = mode ? 'virtual-' : 'full-'
  const samples = []
  $('phases').replaceChildren()
  const names = {
    'field-id': '改按编号', 'field-hours': '改按工时', 'field-priority': '改按优先级',
    'direction-id': '编号顺序反转', 'direction-hours': '工时顺序反转', 'direction-priority': '优先级顺序反转',
    'bench-reverse': '跑分页 · 倒序'
  }
  for (const [key, label] of Object.entries(names)) {
    const bench = key === 'bench-reverse'
    const point = results[bench ? key : prefix + key]
    if (!bench) samples.push(...point[metric])
    const tr = row('phases', [label, '', ...['dom', 'paintEnd', 'present', tail].map(k => point[k].toFixed(2))])
    tr.cells[1].append(chart(point[metric], sessions, stage))
  }
  samples.sort((a, b) => a - b)
  const at = p => samples[Math.ceil(samples.length * p) - 1].toFixed(2)
  stat('median', at(.5), 'ms')
  stat('p95', at(.95), 'ms')
  stat('budget', samples.filter(t => t <= 30).length, '/ ' + samples.length + ' 次')
}

function compareRow(id, name, values, digits) {
  const tr = row(id, [name, ...values.map(n => n.toFixed(digits))])
  values.forEach((v, i) => { if (v === Math.min(...values)) tr.cells[i + 1].className = 'best' })
}

function comparison(index) {
  const strategy = ['keyed', 'slot', 'window'][index]
  const group = engines.map(engine => data.comparison.find(r => r.engine === engine && r.mode === strategy))
  const labels = {
    mount: '挂载列表', reverse: '整表倒序', swap: '交换两行', rotate: '首行移到末尾',
    hours: '按工时排序', blocks: '整段换位', pairs: '相邻行两两互换'
  }
  $('compare').replaceChildren()
  for (const [key, name] of Object.entries(labels)) compareRow('compare', name, group.map(r => r[key]), 3)
  $('method').textContent = methods[index] +
    ` 本表及下方两项在 Chrome 159 采集。每项列表操作测 ${group[0].n} 次，取写入完成时间的中位数。蓝色为该行最短时间，未计入浏览器绘制。`
}

$('date').textContent = data.date
choices('browser', value => { browser = value; phases(); beforeAfter(data.profiles[browser]) })
choices('timing', value => { timing = value; phases() })
choices('rendering', value => { mode = value; phases() })
choices('mode', comparison)
phases()
beforeAfter(data.profiles[browser])
comparison(0)
for (const count of [1000, 10000]) {
  const times = engines.map(engine => data.selection.find(r => r.engine === engine && r.size === count).us)
  compareRow('selection', number(count) + ' 行', times, 2)
}
const stages = { full: '全量挂载', virtual: '按需挂载', idle: '卸载后' }
for (const r of data.usage) row('memory', [
  stages[r.stage], number(r.mounts), number(r.subscriptions), r.jsEventListeners, (r.bytes / 1048576).toFixed(2)
])
