import { subscriptions } from '../trace.js'
import { checkCold } from './cold.js'
import { checkTemplates } from './templates.js'
import { checkBind } from './bind.js'
import { checkShared } from './shared-dom.js'
import { checkDOM } from './dom.js'
import { checkKeyed } from './keyed.js'
import { checkBoard } from './board.js'
import { checkLayout } from './layout.js'
import { checkProjection } from './projection.js'
import { checkWindow } from './window.js'
import { checkPractical } from './practical.js'

const buttons = document.querySelectorAll('article button')
const result = document.querySelector('#result')
const list = document.querySelector('ol')
const functional = [checkTemplates, checkCold, checkDOM, checkKeyed, checkShared, checkBind, checkProjection, checkWindow, checkBoard, checkPractical]
const suites = { functional, layout: [checkLayout], all: [...functional, checkLayout] }

// Exposed only on this isolated test page. No access to another page's stores.
export async function runChecks(suite = 'all') {
  if (!Object.hasOwn(suites, suite)) throw RangeError('未知的检查项')
  if (result.dataset.state === 'running') throw Error('自检正在运行')
  const started = performance.now()
  const before = subscriptions()
  const cases = []
  function report(text) {
    cases.push(text)
    const li = document.createElement('li')
    li.textContent = text
    list.append(li)
  }
  buttons.forEach(button => { button.disabled = true })
  list.replaceChildren()
  result.dataset.state = 'running'
  result.textContent = '正在自检…'
  let error
  try {
    for (const test of suites[suite]) await test(report)
    if (subscriptions() !== before) throw Error('活跃订阅未回到基线')
  } catch (e) {
    error = String(e.message ?? e)
    console.error(e)
  } finally {
    buttons.forEach(button => { button.disabled = false })
  }
  const ok = error === undefined
  result.dataset.state = ok ? 'passed' : 'failed'
  result.textContent = ok ? '全部通过' : '未通过 · ' + error
  return { suite, ok, cases, error, before, after: subscriptions(), ms: performance.now() - started }
}

document.querySelector('#run').addEventListener('click', () => runChecks('functional'))
document.querySelector('#layout').addEventListener('click', () => runChecks('layout'))
