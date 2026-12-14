import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrace, effect, own, onTrace, subscriptions } from '../trace.js'

async function collectErrors(fn) {
  const before = globalThis.reportError
  const messages = []
  try {
    globalThis.reportError = error => messages.push(error.message)
    await fn()
  } finally {
    if (before) globalThis.reportError = before
    else delete globalThis.reportError
  }
  return messages
}

test('清理函数抛错仍释放所有兄弟订阅和登记状态，重复卸载无副作用', async () => {
  const messages = await collectErrors(async () => {
    const app = createTrace('test')
    let freed = 0, closed = 0, cancel
    const stop = effect(() => {
      cancel = own(() => { closed++; throw Error('关闭失败') })
      const a = app.store({ n: 1 })
      effect(() => {
        void a.n
        return () => freed++
      })
      effect(() => {
        void a.n
        return () => { throw Error('清理失败') }
      })
      effect(() => {
        void a.n
        return () => freed++
      })
    })
    assert.equal(subscriptions(), 3)
    stop()
    stop()
    cancel()
    assert.equal(closed, 1)
    assert.equal(freed, 2)
    assert.equal(subscriptions(), 0)
    assert.deepEqual(app.getStores(), {})
  })
  assert.deepEqual(messages, ['关闭失败', '清理失败'])
})

test('追踪监听报错仍能通知其他消费者，后续微任务仍可更新', async () => {
  const messages = await collectErrors(async () => {
    const app = createTrace('listener')
    const records = [], values = []
    const doc = app.store({ text: 'A' })
    const fail = onTrace(() => { throw Error('插件故障') })
    const listener = onTrace(({ type }) => records.push(type))
    const stop = effect(() => { values.push(doc.text) })
    app.tx('更新', () => doc.text = 'B')
    await Promise.resolve()
    app.undo()
    await Promise.resolve()
    listener()
    fail()
    stop()
    assert.deepEqual(records, ['tx', 'undo'])
    assert.deepEqual(values, ['A', 'B', 'A'])
    assert.equal(subscriptions(), 0)
  })
  assert.deepEqual(messages, ['插件故障', '插件故障'])
})
