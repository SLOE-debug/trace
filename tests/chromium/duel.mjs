import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { base, launch, settle } from './browser.mjs'
import { engines, scenarios } from '../../bench/duel/model.js'

const { page, browser, check } = await launch()
const get = selector => page.locator(selector)
const bad = []
page.on('response', response => {
  if (response.status() >= 400) bad.push([response.status(), response.url()])
})
page.on('pageerror', e => bad.push(e.message))

function rank(values, q) {
  return values.toSorted((a, b) => a - b)[Math.ceil(q * values.length) - 1]
}

async function metrics(data, meta) {
  const options = get('#results > .controls [role=group]').first()
  const tail = get('#results > .controls [role=group]').last()
  const entries = Object.keys(scenarios)
  for (const [index, metric] of ['dom', 'present', 'delta'].entries()) {
    await options.locator('button').nth(index).click()
    for (const q of [0.5, 0.95]) {
      await tail.locator('button').nth(q === 0.5 ? 0 : 1).click()
      const lines = await get('#cases .case').evaluateAll(rows =>
        rows.map(row => Array.from(row.cells, cell => cell.innerText.trim())))
      assert.equal(lines.length, entries.length)
      for (const [i, op] of entries.entries()) {
        assert.equal(lines[i][0], scenarios[op])
        for (const [j, engine] of engines.entries()) {
          const bucket = data.samples.filter(s => s.engine === engine && s.op === op)
          if (engine === 'native' && i >= 10) {
            assert.equal(lines[i][j + 1], '—')
            assert.equal(bucket.length, 0)
            continue
          }
          assert.equal(bucket.length, data.rounds)
          const nums = bucket.map(s => metric === 'delta' ? (s.after - s.before) / 1024 : s[metric])
          assert.equal(lines[i][j + 1], rank(nums, q).toFixed(metric === 'delta' ? 2 : 3))
        }
      }
    }
  }
  for (const [i, name] of Object.values(scenarios).entries()) {
    await get('#cases .case button').nth(i).click()
    assert.equal(await get('#detail h3').innerText(), name)
    assert.equal(await get('#detail tbody tr').count(), i === entries.indexOf('input') ? 9 : 8)
    const rows = meta.summary.filter(r => r.op === entries[i])
    const pipeline = await get('#detail tbody tr').evaluateAll(lines =>
      lines.map(r => Array.from(r.cells).slice(1).map(td => td.textContent.trim())))
    for (const [index, key] of ['dom', 'gc', 'style', 'layout', 'prepaint', 'paint', 'paintEnd', 'present'].entries()) {
      assert.deepEqual(pipeline[index], rows.map(r => r[key + '95'].toFixed(3)))
    }
    await graph(rows, i === 0)
    if (i === 1 || i === 11) await distribution(rows)
  }
  await get('#detail details:not(.spread) summary').first().click()
  const top = meta.summary.find(r => r.engine === 'trace' && r.op === 'options').hot.top
  assert.deepEqual(await get('#detail details[open] .hot code').allTextContents(), top.map(t => t[0]))
  console.log('55 组 × 3 个指标 × 2 个分位数逐格匹配，管线、火焰图和 CPU 采样切换通过')
}

async function graph(rows, zoom, area = '#detail', index = 0) {
  const dlg = get(area + ' dialog.flame').nth(index), bars = dlg.locator('.flame-tree button')
  const nodes = tree => 1 + tree[2].reduce((n, child) => n + nodes(child), 0)
  const before = await page.evaluate(async () => (await import('../../trace.js')).subscriptions())
  await get(area + ' .show-flame').nth(index).click()
  assert.equal(await dlg.isVisible(), true)
  for (const [i, { hot }] of rows.entries()) {
    await dlg.locator('.switch button').nth(i).click()
    assert.equal(hot.n, hot.tree[1])
    assert.equal(await bars.count(), nodes(hot.tree))
    assert.equal(await bars.first().textContent(), hot.tree[0])
    if (zoom) {
      const child = hot.tree[2][0]
      await bars.nth(1).click()
      assert.equal(await bars.count(), nodes(child))
      assert.equal(await bars.first().textContent(), child[0])
      await dlg.getByText('上一级', { exact: true }).click()
      assert.equal(await bars.count(), nodes(hot.tree))
    }
  }
  if (zoom) await page.keyboard.press('Escape')
  else await dlg.getByText('关闭', { exact: true }).click()
  await bars.first().waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(async () => (await import('../../trace.js')).subscriptions()), before)
}

async function distribution(rows) {
  const view = get('.spread'), dots = view.locator('.point')
  await view.locator('summary').click()
  await dots.first().waitFor({ state: 'attached' })
  const metric = get('#results > .controls [role=group]').first().locator('button')
  for (const [j, key] of ['dom', 'present', 'delta'].entries()) {
    await metric.nth(j).click()
    assert.equal(await dots.count(), rows.length * rows[0].n)
    const matrix = await view.locator('tbody tr').evaluateAll(lines =>
      lines.map(r => Array.from(r.cells).slice(1).map(td => td.textContent.trim())))
    assert.equal(matrix.length, rows[0].n)
    for (const [k, values] of matrix.entries()) {
      assert.deepEqual(values, rows.map(r => key === 'delta'
        ? (r.series[key][k] / 1024).toFixed(2) : r.series[key][k].toFixed(3)))
    }
  }
  await view.locator('summary').click()
  await dots.first().waitFor({ state: 'detached' })
}

async function resources(data) {
  const select = get('#memory select')
  assert.equal(await select.locator('option').count(), 9)
  for (const q of [0.5, 0.95]) {
    await get('#memory button').nth(q === 0.5 ? 0 : 1).click()
    for (let i = 0; i < 9; i++) {
      const [id] = await select.selectOption({ index: i })
      const rows = await get('#memory .wide tbody tr').evaluateAll(rows =>
        rows.map(row => Array.from(row.cells, cell => cell.innerText.trim())))
      const ids = engines.filter(engine => engine !== 'native' || /^(list|large)-/.test(id))
      assert.equal(rows.length, ids.length)
      for (const [j, engine] of ids.entries()) {
        const bucket = data.memory.samples.filter(r => r.engine === engine && r.group + '-' + r.op === id)
        assert.equal(bucket.length, data.memory.rounds)
        const values = ['baseline', 'peak', 'steady', 'settled', 'idle'].map(key =>
          (rank(bucket.map(r => key === 'peak' ? r.peak : r[key].heap), q) / 1e6).toFixed(2))
        assert.deepEqual(rows[j].slice(1, 6), values)
      }
    }
  }
  const core = data.sizes.rows.find(row => row.file === 'trace.js').minGzip
  const budget = 5 * 1024
  assert.equal(await get('#packages .controls strong').innerText(), '内核 ' + (core / 1024).toFixed(1) + ' KB')
  const summary = await get('#packages .explain').innerText()
  const margin = (core > budget ? '超出 ' : '剩余 ') + Math.abs(budget - core).toLocaleString('en-US') + ' B'
  for (const label of ['5 KiB', core.toLocaleString('en-US') + ' B', '5,120 B', margin])
    assert.ok(summary.includes(label), '体积说明缺少 ' + label)
  for (const [index, engine] of ['trace', 'vue'].entries()) {
    const files = data.sizes.rows.filter(r => r.engine === engine)
    const actual = await get('#packages tfoot tr').nth(index).locator('td').allInnerTexts()
    for (const [col, key] of ['gzip', 'minGzip'].entries()) {
      const total = files.reduce((a, r) => a + r[key], 0)
      assert.equal(actual[col], (total / 1024).toFixed(2) + ' KiB')
    }
  }
  await get('#memory .stress summary').click()
  const stress = await get('.stress tbody tr').evaluateAll(lines =>
    lines.map(r => Array.from(r.cells).slice(2).map(td => td.textContent.trim())))
  assert.equal(stress.length, 13)
  for (const [i, { rounds, baseline }] of data.cycles.runs.entries()) {
    const nodes = rounds.map(r => r.nodes - baseline.nodes)
    assert.equal(rounds.length, 24)
    const total = rounds.reduce((sum, r) => sum + r.watched, 0)
    assert.deepEqual(stress[i], [total.toLocaleString('zh-CN'), '0', String(nodes[0]), String(nodes.at(-1)),
      Math.min(...nodes) + ' ～ ' + Math.max(...nodes),
      String(Math.max(...rounds.map(r => r.listeners - baseline.listeners)))])
  }
  assert.equal(await get('#solid tbody tr').count(), 3)
  console.log('9 组内存数据、13 组反复卸载、两套体积和 SolidJS 历史表通过')
}

async function coldPairs(timings) {
  const view = get('#cold .cold-pairs')
  const series = (key, op) => timings.filter(s => s.key === key && s.op === op)
  const wins = (key, other, op = 'mount10k') => {
    const base = series(other, op)
    return series(key, op).filter((r, i) => r.dom < base[i].dom).length + ' / ' + base.length
  }
  const expected = [wins('trace', 'property'), wins('trace4', 'vue4'), wins('trace4', 'vue4', 'update4')]
  assert.deepEqual((await get('#cold .paired').innerText()).match(/\d+ \/ \d+/g), expected)
  const dots = view.locator('.point'), switches = view.locator('.switch')
  await view.locator('summary').click()
  await dots.first().waitFor({ state: 'attached' })
  for (const [i, op] of ['mount1k', 'mount10k', 'update4'].entries()) {
    await switches.first().locator('button').nth(i).click()
    const trace = series('trace4', op), vue = series('vue4', op)
    for (const [j, field] of ['dom', 'present'].entries()) {
      await switches.last().locator('button').nth(j).click()
      const rows = await view.locator('tbody tr').evaluateAll(rows =>
        rows.map(r => Array.from(r.cells, c => c.textContent)))
      assert.equal(await dots.count(), 2 * trace.length)
      assert.deepEqual(rows, trace.map((t, n) => [String(n + 1), t[field].toFixed(3), vue[n][field].toFixed(3)]))
    }
  }
  await view.locator('summary').click()
  await dots.first().waitFor({ state: 'detached' })
}

async function cold(meta) {
  const raw = await page.evaluate(async () => (await fetch('./cold.json')).text())
  assert.equal(createHash('sha256').update(raw).digest('hex'), meta.coldSha)
  const controls = JSON.parse(raw)
  const root = await get('#results').elementHandle()
  const keys = ['trace', 'previous', 'vue', 'trace4', 'previous4', 'vue4', 'property', 'previousProperty']
  let checked = 0
  for (const [index, mode] of ['performance', 'default'].entries()) {
    await get('#cold > .controls .switch').first().locator('button').nth(index).click()
    const { timings, memory } = controls.find(r => r.scheduling === mode)
    for (const [button, q] of [0.5, 0.95].entries()) {
      await get('#cold > .controls .switch').last().locator('button').nth(button).click()
      const cells = await get('#cold tbody td').allTextContents()
      const expected = []
      for (const key of keys) {
        const times = op => timings.filter(s => s.op === op && s.key === key)
        const at = (op, k) => rank(times(op).map(r => r[k]), q).toFixed(3)
        const heap = field => (rank(memory.filter(r => r.key === key).map(r =>
          field === 'peak' ? r.peak : r[field].heap), q) / 1e6).toFixed(2)
        const update = key.endsWith('4') ? 'update4' : 'update'
        expected.push(at('mount1k', 'dom'), at('mount10k', 'dom'), at('mount10k', 'present'),
          at(update, 'dom'), at(update, 'present'),
          heap('peak'), heap('steady'), heap('idle'), times('mount10k')[0].subscriptions?.toLocaleString('zh-CN') ?? '—')
      }
      assert.deepEqual(cells, expected)
      const comparison = await get('#cold .comparison').innerText()
      const ms = (id, field) => rank(timings.filter(r => r.key === id && r.op === 'mount10k').map(r => r[field]), q)
      for (const [id, key] of [['previous', 'dom'], ['vue', 'dom'], ['vue', 'present']]) {
        const diff = ms('trace', key) - ms(id, key)
        const label = diff ? (diff < 0 ? '少用 ' : '多用 ') + Math.abs(diff).toFixed(3) + ' ms' : '用时相同'
        assert.ok(comparison.includes(label), label)
      }
      checked += cells.length
    }
    await coldPairs(timings)
  }
  for (const [i, op] of ['four1k', 'four10k', 'update4'].entries()) {
    const rows = meta.fourProfiles.filter(row => row.op === op)
    assert.deepEqual(rows.map(r => r.engine), ['trace', 'vue'])
    await graph(rows, i === 1, '#cold', i)
  }
  assert.ok(await root.evaluate(el => el === document.querySelector('#results')), '切换调度不应重建整页')
  await root.dispose()
  console.log('四列逐轮读数、冷挂载两种调度和两档分位数通过', checked, '格')
}

async function arrays(meta) {
  const data = await page.evaluate(async () => (await fetch('../pulse/arrays.json')).json())
  assert.equal(data.hashes.current, meta.sizes.rows.find(r => r.file === 'trace.js').sha256)
  assert.equal(data.reference, meta.controls[0].reference)
  assert.equal(data.samples.length, 56)
  const rows = await get('#arrays tbody tr').evaluateAll(elements =>
    elements.map(row => Array.from(row.cells, cell => cell.textContent.trim())))
  assert.deepEqual(rows.map(row => row[0]), ['filter', 'map', 'reduce', 'forEach', 'some', 'every', 'find'])
  for (const [method, ...cells] of rows) {
    const times = version => data.samples.filter(row => row.version === version)
      .map(item => item.values.find(v => v.method === method).ms)
    assert.deepEqual(cells, [.5, .95].flatMap(q =>
      ['current', 'previous'].map(version => rank(times(version), q).toFixed(3))))
  }
  console.log('七种数组方法、两版内核和两档分位数均与原始读数相符')
}

async function layout() {
  await get('#cold .cold-pairs summary').click()
  await get('#cold .point').first().waitFor({ state: 'attached' })
  for (const width of [1440, 1200, 1080, 1061, 820, 681, 680, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await settle(page)
    const sizes = await page.evaluate(() => [
      document.documentElement.scrollWidth - innerWidth,
      ...Array.from(document.querySelectorAll('.topbar,main,section,.controls'), el => el.scrollWidth - el.clientWidth)
    ])
    assert.ok(sizes.every(n => n <= 1), width + 'px 溢出 ' + sizes)
  }
  console.log('九种屏宽均无页面横向溢出')
}

try {
  page.setDefaultTimeout(12000)
  await page.goto(base + 'bench/')
  await get('.reports a').first().click()
  await get('#cases').waitFor()
  assert.equal(page.url(), base + 'bench/duel/')
  const { source, meta } = await page.evaluate(async () => ({
    source: await (await fetch('./observations.json')).text(),
    meta: await (await fetch('./results.json')).json()
  }))
  assert.equal(createHash('sha256').update(source).digest('hex'), meta.sha256)
  const data = JSON.parse(source)
  assert.equal(Object.keys(data.evidence).length, 69)
  await metrics(data.timing, meta)
  await resources(data)
  await cold(meta)
  await arrays(meta)
  await layout()
  const hrefs = await get('#site-links a').evaluateAll(links => links.map(link => link.href))
  assert.deepEqual(hrefs, ['', 'lab/', 'mesh/', 'play/', 'bench/'].map(path => base + path))
  await page.goto(base + 'bench/duel/?schedule=default#cold')
  const selected = get('#cold > .controls .switch').first().locator('button[aria-pressed=true]')
  assert.equal(await selected.textContent(), '系统默认')
  assert.ok(await get('#cold .comparison').isVisible())
  assert.deepEqual(bad, [])
  check()
  console.log('读数 SHA-256、站点子路径和跳转通过', base)
} finally { await browser.close() }
