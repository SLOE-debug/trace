import { readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { base, launch, save, settle } from './browser.mjs'
import { percentile } from './timing.mjs'

const engines = ['trace', 'solid1', 'solid2']
const modes = ['keyed', 'slot', 'window']
if (!process.argv[4]) throw Error('请提供独立对照环境的 node_modules 绝对路径')
const packages = resolve(process.argv[4])
const version = name => JSON.parse(readFileSync(resolve(packages, name, 'package.json'))).version
const versions = { solid1: version('solid-v1'), solid2: version('solid-js'), web: version('@solidjs/web') }
const prefix = new URL('__controls/', base).pathname
const files = {
  'solid-v1': prefix + 'solid-v1/dist/solid.js',
  'solid-v1/web': prefix + 'solid-v1/web/dist/web.js',
  'solid-js': prefix + 'solid-js/dist/solid.js',
  'solid-js/internal': prefix + 'solid-js/dist/internal.js',
  '@solidjs/web': prefix + '@solidjs/web/dist/web.js',
  '@solidjs/signals': prefix + '@solidjs/signals/dist/prod/index.js'
}

// Serve local production modules only to the isolated test page. No third-party requests.
async function fixture(page) {
  const scopes = { [prefix + 'solid-v1/']: { 'solid-js': files['solid-v1'] } }
  const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="./pulse.svg">
    <link rel="stylesheet" href="./plugins/row-window.css">
    <style>
      *{box-sizing:border-box} body{font:13px system-ui;margin:0}
      section{height:680px;width:840px;overflow:auto;overflow-anchor:none}
      table{--columns:1fr 3fr 1fr 1fr;width:100%}
      thead tr{background:white;height:36px} tbody tr{height:48px}
      td{border-bottom:1px solid #e6e7eb;padding:0 8px}
    </style>
    <section><table class="row-grid" role="table"><thead role="rowgroup">
      <tr role="row"><th>编号</th><th>标题</th><th>负责人</th><th>工时</th></tr>
    </thead><tbody role="rowgroup"></tbody></table></section>
    <script type="importmap">${JSON.stringify({ imports: files, scopes })}</script>
    <script type="module" src="./control-view.js"></script>`
  await page.route(base + '__controls/**', route => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname).slice(prefix.length)
    const path = resolve(packages, name)
    return path.startsWith(packages + sep) && path.endsWith('.js')
      ? route.fulfill({ path, contentType: 'text/javascript' }) : route.abort()
  })
  await page.route(base + 'control-view.js', route => route.fulfill({
    path: fileURLToPath(new URL('control-view.js', import.meta.url)), contentType: 'text/javascript'
  }))
  await page.route(base + 'compare', route => route.fulfill({
    body: html, contentType: 'text/html',
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
  }))
  await page.goto(base + 'compare')
  await page.waitForFunction(() => !!window.control)
  await settle(page)
}

function summarize(samples, cases) {
  const result = []
  const median = values => +percentile(values).toFixed(3)
  for (const mode of modes) for (const engine of engines) {
    const group = samples.filter(s => s.engine === engine && s.mode === mode)
    const readings = { mode, engine, mount: median(group.map(s => s.mount)) }
    for (const op of cases)
      readings[op] = median(group.map(s => s.rows.find(r => r.op === op).ms))
    result.push(readings)
  }
  return result
}

const { browser, page, check } = await launch()
try {
  await fixture(page)
  const samples = [], behavior = {}
  const cases = await page.evaluate(() => control.cases)
  for (const engine of engines) behavior[engine] = await page.evaluate(e => control.behavior(e), engine)
  const selection = {}
  for (const size of [1000, 10000]) {
    selection[size] = Object.fromEntries(engines.map(e => [e, []]))
    for (let i = 0; i < engines.length; i++) {
      const order = [...engines.slice(i), ...engines.slice(0, i)]
      const data = await page.evaluate(params => control.selection(params), { size, engines: order })
      for (const engine of engines) selection[size][engine].push(...data[engine])
    }
    console.log(size, '行选中切换，每次写入两行', engines.map(e => percentile(selection[size][e])))
    check()
  }
  // One warm-up per pair. Rotate the order of engines, modes and operations every round.
  for (let round = 0; round <= 12; round++) {
    for (let k = 0; k < modes.length; k++) for (let j = 0; j < engines.length; j++) {
      const engine = engines[(round + j + k) % engines.length]
      const mode = modes[(round + k) % modes.length]
      const data = await page.evaluate(params => control.sample(params), { engine, mode, offset: round })
      if (round) samples.push(data)
      check()
    }
  }
  const summary = summarize(samples, cases)
  console.log('Chromium', browser.version(), versions)
  console.table(summary)
  console.log(behavior)
  save('comparison', { version: browser.version(), versions, summary, behavior, selection, samples })
} finally {
  await browser.close()
}
