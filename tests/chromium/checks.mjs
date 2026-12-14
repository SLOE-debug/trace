import assert from 'node:assert/strict'
import { base, launch } from './browser.mjs'

const { page, browser, check } = await launch()
try {
  await page.goto(base + 'tests/?tag=A&tag=B&q=%E5%B7%A5%20%E5%8D%95#top')
  const report = await page.evaluate(async () => {
    const { runChecks } = await import('./checks.js')
    return runChecks()
  })
  assert.ok(report.ok, report.error)
  assert.equal(report.before, 0)
  assert.equal(report.after, 0)
  assert.ok(report.cases.length >= 29)
  console.log(report.cases.length, '项页面检查通过，订阅回到', report.after)
  const state = await page.evaluate(async () => {
    const { router } = await import('../plugins/router.js')
    const { subscriptions, getStores } = await import('../trace.js')
    const original = location.href
    const initial = history.length
    const { route, dispose } = router({ replace: true, name: 'test' })
    const result = {
      pathname: route.path, query: { ...route.query }, hash: route.hash, unchanged: location.href === original
    }
    route.query.tag = [...route.query.tag, '第三项']
    delete route.query.q
    route.query.note = '中 文 & 100%'
    route.hash = '#preview'
    await Promise.resolve()
    result.tags = new URLSearchParams(location.search).getAll('tag')
    result.note = new URLSearchParams(location.search).get('note')
    result.removed = !new URLSearchParams(location.search).has('q')
    result.sameLength = history.length === initial
    const change = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }))
    location.hash = '#later'
    await change
    result.changed = route.hash
    dispose()
    route.query.note = '已停止'
    await Promise.resolve()
    result.stopped = new URLSearchParams(location.search).get('note')
    result.subscriptions = subscriptions()
    result.stores = Object.keys(getStores())
    return result
  })
  assert.deepEqual(state, {
    pathname: new URL('tests/', base).pathname, query: { tag: ['A', 'B'], q: '工 单' }, hash: '#top', unchanged: true,
    tags: ['A', 'B', '第三项'], note: '中 文 & 100%', removed: true, sameLength: true,
    changed: '#later', stopped: '中 文 & 100%', subscriptions: 0, stores: []
  })
  check()
  console.log('多值参数、中文编码、删除、替换、锚点和停止路由通过')
} finally { await browser.close() }
