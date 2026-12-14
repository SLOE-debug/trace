import { subscriptions } from '../trace.js'
import { measure } from './measure.js'
import { cases } from './workload.js'

const $ = id => document.getElementById(id)
const run = $('run'), status = $('progress'), stage = $('stage')
const repeat = $('repeat')
const count = n => n.toLocaleString('zh-CN')
const mb = n => (n / 1048576).toFixed(2)
const pair = (a, b) => a + ' → ' + b
const memory = typeof performance.memory?.usedJSHeapSize === 'number'
if (!memory) $('guide').textContent = '当前浏览器未提供 JS 堆读数，内存栏显示“未提供”。测试时请保持此页在前台。'

function display(row, values) {
  values.forEach((value, i) => { row.cells[i + 1].textContent = value })
}

const rows = cases.map((task, i) => {
  const row = $('results').insertRow()
  row.insertCell().textContent = task.name
  for (let j = 0; j < 6; j++) row.insertCell().textContent = '—'
  const button = document.createElement('button')
  button.className = 'button'
  button.textContent = '运行'
  button.setAttribute('aria-label', '单独测试' + task.name)
  button.addEventListener('click', () => runSuite([i]))
  row.insertCell().append(button)
  return row
})

async function runSuite(ids) {
  const controls = document.querySelectorAll('main button, main input')
  const rounds = repeat.checked ? 5 : 1
  controls.forEach(control => { control.disabled = true })
  let finished = 0
  status.dataset.state = 'running'
  try {
    for (const i of ids) {
      const task = cases[i], row = rows[i]
      $('stage-label').textContent = task.name
      row.dataset.state = 'running'
      for (const cell of [row.cells[1], row.cells[2]]) cell.removeAttribute('title')
      display(row, Array(6).fill('…'))
      const samples = []
      for (let j = 1; j <= rounds; j++) {
        const progress = rounds === 1 ? '' : ` · 第 ${j} 轮`
        status.textContent = `正在测试 ${finished + 1} / ${ids.length} · ${task.name}${progress}`
        samples.push(await measure(stage, task, n => { $('active').textContent = count(n) }))
      }
      const mid = field => samples.toSorted((a, b) => a[field] - b[field])[Math.floor(rounds / 2)]
      if (rounds > 1) {
        for (const [i, key] of ['ms', 'nextFrame'].entries())
          row.cells[i + 1].title = samples.map(x => x[key].toFixed(2) + ' ms').join('，')
      }
      const { ms, before, after, heapBefore, heapAfter, moves, mounted } = mid('ms')
      display(row, [ms.toFixed(2), mid('nextFrame').nextFrame.toFixed(2), moves ?? '—', count(mounted),
        pair(count(before), count(after)),
        heapBefore == null || heapAfter == null ? '未提供' : pair(mb(heapBefore), mb(heapAfter))])
      row.dataset.state = 'done'
      finished++
    }
    status.dataset.state = 'done'
    status.textContent = `${finished} 项测试通过 · 每项 ${rounds} 轮 · 卸载后订阅均已释放`
  } catch (error) {
    rows[ids[finished]].dataset.state = 'failed'
    status.dataset.state = 'failed'
    status.textContent = '测试失败 · ' + error.message
  } finally {
    $('active').textContent = count(subscriptions())
    $('stage-label').textContent = '测试列表已卸载'
    controls.forEach(control => { control.disabled = false })
  }
}

run.addEventListener('click', () => runSuite(cases.map((_, i) => i)))
