import assert from 'node:assert/strict'
import { base, launch, settle, capture, save } from './browser.mjs'
import { summary, timings } from './timing.mjs'

async function sortBoard(page, virtual) {
  await page.evaluate(async virtual => {
    const body = document.querySelector('tbody')
    const direction = document.querySelector('#direction'), select = document.querySelector('#sort')
    const original = new Map(Array.from(body.children, row => [row.id, row]))
    const fields = ['id', 'hours', 'priority']
    const priorities = ['低', '中', '高', '紧急']
    const rank = tr => {
      if (select.value === 'id') return +tr.dataset.id
      if (select.value === 'hours') return +tr.querySelector('.estimate').textContent
      return priorities.indexOf(tr.querySelector('.priority').textContent)
    }
    const frame = () => new Promise(requestAnimationFrame)
    async function measure(label, action) {
      await frame()
      performance.mark(label + ':start')
      action()
      await Promise.resolve()
      await Promise.resolve()
      performance.mark(label + ':dom')
      await frame()
      performance.mark(label + ':raf')
      await frame()

      if (body.parentElement.ariaRowCount !== '1001' ||
        (virtual ? !body.childElementCount || body.childElementCount > 32 : body.childElementCount !== 1000))
        throw Error('数据总数或挂载行数错误')
      const sign = direction.textContent.includes('升序') ? 1 : -1
      let last
      for (const tr of body.children) {
        const value = rank(tr)
        if (!virtual && original.get(tr.id) !== tr) throw Error('全量重排替换了节点')
        if (last != null && (value - last) * sign < 0) throw Error('排序不正确')
        last = value
      }
    }
    for (let i = 0; i < 25; i++) {
      for (let j = 0; j < fields.length; j++) {
        const field = fields[(i + j) % fields.length]
        await measure('field-' + field, () => {
          select.value = field
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })
        await measure('direction-' + field, () => direction.click())
      }
    }
  }, virtual)
}

async function reverseBench(page) {
  await page.evaluate(async () => {
    const { cases } = await import('./workload.js')
    const { measure } = await import('./measure.js')
    const task = cases.find(c => c.moves === 999)
    const host = document.querySelector('#stage')
    for (let i = 0; i < 25; i++) {
      const result = await measure(host, task)
      if (result.mounted !== 1000 || result.moves !== 999) throw Error('跑分未覆盖全量倒序')
    }
  })
}

const lab = await launch()
const { browser, page } = lab
const report = { version: browser.version(), mounts: {}, summary: {}, samples: {} }

function record(name, result) {
  assert.equal(result.length, 25)
  report.samples[name] = result
  report.summary[name] = summary(result)
  const { dom, paintEnd, present, present95, over30 } = report.summary[name]
  console.log(name, { dom, paintEnd, present, present95, over30 })
}

try {
  console.log('Chromium', browser.version())
  for (const virtual of [false, true]) {
    const mode = virtual ? 'virtual' : 'full'
    await page.goto(base + (virtual ? '?virtual' : ''))
    await settle(page)
    report.mounts[mode] = await page.evaluate(async () => {
      const { subscriptions } = await import('./trace.js')
      const rows = [...document.querySelector('tbody').children]
      return { mounted: rows.length, layout: rows.filter(row => row.offsetHeight > 0).length, subscriptions: subscriptions() }
    })
    console.log(mode, report.mounts[mode])
    await page.locator('#sort').selectOption('priority')
    await settle(page)
    const trace = await capture(lab, mode, () => sortBoard(page, virtual))
    for (const kind of ['field', 'direction']) for (const field of ['id', 'hours', 'priority']) {
      const label = kind + '-' + field
      record(mode + '-' + label, timings(trace, label))
    }
  }
  await page.goto(base + 'bench/')
  await page.locator('.stage').evaluate(el => el.scrollIntoView({ block: 'center' }))
  await settle(page)
  const trace = await capture(lab, 'bench-reverse', () => reverseBench(page))
  record('bench-reverse', timings(trace, 'trace-bench'))
  save('profile', report)
} finally {
  await browser.close()
}
