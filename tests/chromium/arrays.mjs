// Isolate array bookkeeping from per-item object subscriptions. Use plain markup
// and change the same raw array from a second trace, once per fresh computation.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { base, capture, launch, save } from './browser.mjs'
import { rotate } from './vue/order.mjs'
import { reference } from './vue/cold-stats.mjs'
import { hashes, methods, readMarks, root, sha, summarize, versions } from './array-stats.mjs'

async function exercise(order) {
  const { createTrace, html, mount, subscriptions } = await import('../trace.js')
  const host = document.querySelector('main')
  const negative = n => n < 0
  const read = {
    filter: xs => xs.filter(negative).length,
    map: xs => +xs.map(negative).at(-1),
    reduce: xs => xs.reduce((total, n) => total + negative(n), 0),
    forEach(xs) {
      let total = 0
      xs.forEach(n => { total += negative(n) })
      return total
    },
    some: xs => +xs.some(negative),
    every: xs => +!xs.every(n => n >= 0),
    find: xs => +(xs.find(negative) !== undefined)
  }
  for (const method of order) {
    const rows = Array.from({ length: 10000 }, (_, i) => i + 1)
    const source = createTrace().store({ rows, get count() { return read[method](this.rows) } })
    const mirror = createTrace().store(rows)
    const stop = mount(host, () => html`<output>${() => source.count}</output>`)
    if (host.textContent !== '0') throw Error(method + ' 初值错误')
    performance.mark(method + ':start')
    mirror[9999] = -10000
    await Promise.resolve()
    performance.mark(method + ':dom')
    if (host.textContent !== '1') throw Error(method + ' 末项修改没有传到页面')
    stop()
    if (subscriptions()) throw Error(method + ' 卸载后仍有订阅')
  }
  return subscriptions()
}

async function run() {
  const modules = {
    current: readFileSync(new URL('trace.js', root)),
    previous: execFileSync('git', ['show', reference + ':trace.js'], { cwd: root, windowsHide: true })
  }
  for (const version of versions) assert.equal(sha(modules[version]), hashes[version])
  const h = await launch(), { browser, page } = h
  const data = { chrome: browser.version(), reference, hashes, rounds: 28, samples: [] }
  try {
    let body
    const url = base + '__arrays__/index.html'
    await page.route(url, route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><link rel=icon href="data:,"><main></main>'
    }))
    await page.route(base + 'trace.js', route => route.fulfill({ contentType: 'text/javascript', body }))
    for (let round = 0; round < data.rounds; round++) {
      const order = rotate(methods, round)
      for (const version of rotate(versions, round)) {
        body = modules[version]
        await page.goto(url)
        let after
        const events = await capture(h, 'arrays-' + round + '-' + version, async () => {
          after = await page.evaluate(exercise, order)
        })
        data.samples.push({
          version, round, after, digest: sha(JSON.stringify(events)), values: readMarks(events, order)
        })
      }
    }
  } finally { await browser.close() }
  data.summary = summarize(data)
  save('arrays', data)
  return data
}

function check(dir) {
  const data = JSON.parse(readFileSync(dir ? resolve(dir, 'arrays.json') : new URL('bench/pulse/arrays.json', root)))
  assert.deepEqual(data.summary, summarize(data))
  if (dir) for (const row of data.samples) {
    const name = 'arrays-' + row.round + '-' + row.version + '.json.gz'
    const events = JSON.parse(gunzipSync(readFileSync(resolve(dir, name)))).traceEvents
    assert.equal(sha(JSON.stringify(events)), row.digest)
    assert.deepEqual(readMarks(events, rotate(methods, row.round)), row.values)
  }
  return data
}

const data = process.argv[2] === '--check' ? check(process.argv[3]) : await run()
console.log('末项跨容器写入到 DOM 更新，用时 ms', data.chrome, data.rounds, '轮')
console.table(data.summary)
