import assert from 'node:assert/strict'
import { base, launch } from './browser.mjs'

const { browser, page: left, check } = await launch()
const right = await left.context().newPage()
const errors = []
right.on('pageerror', e => errors.push(e.message))
const both = [left, right]
const wait = (page, text) => page.waitForFunction(expected => probe.doc.text === expected, text, { timeout: 4000 })

async function attach(page, indexed, key, initial, editNow) {
  await page.evaluate(async options => {
    const { store, effect, subscriptions } = await import('../trace.js')
    const { persist } = await import('../plugins/persist.js')
    const data = window.probe = { mounts: 0, errors: [], subscriptions }
    data.stop = effect(() => {
      data.mounts++
      const doc = data.doc = store({
        text: options.initial, nested: { count: 0 }, local: options.initial,
        get upper() { return this.text.toUpperCase() }
      })
      data.link = persist(doc, options.key, {
        indexed: options.indexed,
        fields: ['text', 'nested', 'upper'],
        onError: e => data.errors.push(e.name)
      })
      if (options.editNow) doc.text = options.editNow
    })
    await data.link.ready
    await data.link.flush()
  }, { indexed, key, initial, editNow })
}

async function verify(indexed) {
  const key = 'test-' + indexed
  await attach(left, indexed, key, '甲')
  await attach(right, indexed, key, '乙')
  assert.deepEqual(await right.evaluate(() => [probe.doc.text, probe.doc.local, probe.doc.upper]), ['甲', '乙', '甲'])
  await left.evaluate(() => {
    for (let n = 0; n < 100; n++) probe.doc.text = '编辑' + n
    probe.doc.nested.count = 42
    return probe.link.flush()
  })
  await wait(right, '编辑99')
  assert.equal(await right.evaluate(() => probe.doc.nested.count), 42)
  await right.evaluate(() => {
    probe.doc.text = '反向更新'
    probe.doc.local = '仅本页'
    return probe.link.flush()
  })
  await wait(left, '反向更新')
  assert.equal(await left.evaluate(() => probe.doc.local), '甲')

  // Compare concurrent writers to a new reader of the actual committed document.
  // Either writer may finish last. All three pages must agree on that same value.
  const reader = await left.context().newPage()
  await reader.goto(base + 'tests/')
  try {
    for (let round = 1; round <= 5; round++) {
      const choices = ['左' + round, '右' + round]
      await Promise.all(both.map((page, i) => page.evaluate(value => {
        probe.doc.text = value
        return probe.link.flush()
      }, choices[i])))
      await attach(reader, indexed, key, '独立读取')
      const committed = await reader.evaluate(() => probe.doc.text)
      assert.ok(choices.includes(committed))
      await Promise.all(both.map(page => wait(page, committed)))
      await reader.evaluate(() => { probe.stop(); return probe.link.flush() })
    }
    assert.equal(await reader.evaluate(() => probe.subscriptions()), 0)
  } finally { await reader.close() }

  // Unmount before the reactive microtask. The last draft must still commit.
  await right.evaluate(() => { probe.doc.text = '最后一笔'; probe.stop(); return probe.link.flush() })
  await wait(left, '最后一笔')
  await right.reload()
  await attach(right, indexed, key, '无')
  assert.equal(await right.evaluate(() => probe.doc.text), '最后一笔')
  await right.evaluate(() => probe.stop())
  await attach(right, indexed, key, '无', '恢复完成前输入')
  await wait(left, '恢复完成前输入')
  await left.evaluate(() => probe.stop())
  await right.evaluate(() => { probe.doc.text = '停止后'; return probe.link.flush() })
  await right.evaluate(() => probe.stop())
  for (const page of both) {
    const data = await page.evaluate(() => [probe.mounts, probe.errors, probe.subscriptions()])
    assert.deepEqual(data, [1, [], 0])
  }
  assert.equal(await left.evaluate(() => probe.doc.text), '恢复完成前输入')
  console.log(indexed ? 'IndexedDB' : 'localStorage', '首次保存、双向同步、并发保存、独立复读、字段选择、重载和卸载通过')
}

try {
  await Promise.all(both.map(page => page.goto(base + 'tests/')))
  for (const indexed of [false, true]) await verify(indexed)
  const result = await left.evaluate(async () => {
    const { store, subscriptions } = await import('../trace.js')
    const { persist } = await import('../plugins/persist.js')
    const seen = []
    const data = store({ text: '保留', get watched() { return this.text + '!' } })
    localStorage.setItem('bad', '[]')
    const link = persist(data, 'bad', { onError: e => seen.push(e.name) })
    await link.ready
    if (data.text !== '保留') throw Error('损坏的存档覆盖了默认值')
    const save = Storage.prototype.setItem
    try {
      Storage.prototype.setItem = () => { throw new DOMException('已满', 'QuotaExceededError') }
      data.text = '重试'
      await link.flush()
    } finally { Storage.prototype.setItem = save }
    await link.flush()
    link.dispose()
    return [seen, JSON.parse(localStorage.getItem('bad')), subscriptions()]
  })
  assert.deepEqual(result, [['TypeError', 'QuotaExceededError'], { text: '重试' }, 0])
  check()
  assert.deepEqual(errors, [])
  console.log('损坏存档隔离、存储失败重试、忽略计算属性通过')
} finally { await browser.close() }
