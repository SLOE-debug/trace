// Compare the same full, keyed 1,000-row operation against a separately served snapshot.
import assert from 'node:assert/strict'
import { base, launch, settle, capture, save } from './browser.mjs'
import { summary, timings } from './timing.mjs'

const previous = process.argv[4]
if (!previous) throw Error('请提供旧版工作台的静态 HTTP 根地址')

async function prepare(page, url, bench) {
  await page.goto(new URL(bench ? 'bench/' : '.', url).href)
  await page.evaluate(async bench => {
    const rows = document.querySelector(bench ? '#stage' : 'tbody')
    let flip
    if (bench) {
      const { create, cases } = await import('./workload.js')
      const fixture = create(rows, 1000)
      const task = cases.find(c => c.moves === 999)
      flip = () => task.run(fixture.state)
      rows.parentElement.parentElement.scrollIntoView({ block: 'center' })
    } else {
      const button = document.querySelector('#direction')
      flip = () => button.click()
    }

    const original = [...rows.children]
    if (original.length !== 1000) throw Error('未挂载全部工单')
    let backwards = false
    const frame = () => new Promise(requestAnimationFrame)
    window.reverseOnce = async () => {
      await frame()
      performance.mark('reverse:start')
      flip()
      await Promise.resolve()
      await Promise.resolve()
      performance.mark('reverse:dom')
      await frame()
      performance.mark('reverse:raf')
      await frame()
      backwards = !backwards
      if (rows.childElementCount !== original.length) throw Error('行数意外变化')
      for (let i = 0; i < original.length; i++)
        if (rows.children[i] !== original[backwards ? 999 - i : i]) throw Error('节点或顺序不一致')
    }
  }, bench)
  await settle(page)
  await page.evaluate(() => reverseOnce())
}

const lab = await launch()
const { browser, page } = lab
const samples = {}, results = {}
try {
  for (let i = 0; i < 5; i++) {
    for (const bench of [false, true]) {
      for (const old of i % 2 ? [false, true] : [true, false]) {
        const name = (old ? 'before' : 'after') + (bench ? '-bench' : '-board')
        await prepare(page, old ? previous : base, bench)
        const trace = await capture(lab, name + '-' + i, () => page.evaluate(async () => {
          for (let n = 0; n < 5; n++) await reverseOnce()
        }))
        const group = timings(trace, 'reverse')
        assert.equal(group.length, 5)
        samples[name] ??= []
        samples[name].push(...group)
      }
    }
  }
  for (const [name, points] of Object.entries(samples)) results[name] = summary(points)
  console.table(results)
  save('ab', { version: browser.version(), results, samples })
} finally {
  await browser.close()
}
