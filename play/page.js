import { editor } from './editor.js'
import { preview, read, resources } from './preview.js'

const get = id => document.getElementById(id)
const tabs = [...document.querySelectorAll('[data-example]')]
const code = get('code')
const feedback = get('feedback')
const hint = feedback.textContent
const player = preview(get('surface'), get('status'), get('error'))
const drafts = new Map()
const originals = new Map()
let assets, selected, timer, notice

function message(text) {
  clearTimeout(notice)
  feedback.textContent = text
  notice = setTimeout(() => { feedback.textContent = hint }, 2200)
}

function run() {
  clearTimeout(timer)
  if (assets) player.run(assets, code.value)
}

function schedule() {
  clearTimeout(timer)
  player.report('wait')
  timer = setTimeout(run, 200)
}

const setCode = editor(code, get('lines'), get('caret'), schedule, run)
function choose(tab) {
  if (selected) drafts.set(selected, code.value)
  selected = tab.dataset.example
  for (const item of tabs) item.setAttribute('aria-pressed', item === tab)
  setCode(drafts.get(selected) ?? originals.get(selected))
  clearTimeout(notice)
  feedback.textContent = hint
  run()
}

get('run').onclick = run
get('reset').onclick = () => {
  setCode(originals.get(selected))
  message('已恢复当前示例')
  run()
}
get('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(code.value)
    message('代码已复制')
  } catch {
    code.focus()
    code.select()
    message('已全选，请按 Ctrl+C 复制')
  }
}

async function start() {
  const [bundle, ...examples] = await Promise.all([
    resources(), ...tabs.map(tab => read(`./examples/${tab.dataset.example}.js`))
  ])
  assets = bundle
  tabs.forEach((tab, i) => {
    originals.set(tab.dataset.example, examples[i].trimEnd())
    tab.onclick = () => choose(tab)
  })
  code.disabled = get('run').disabled = get('reset').disabled = get('copy').disabled = false
  choose(tabs[0])
}

start().catch(error => player.report('error', error.message))
