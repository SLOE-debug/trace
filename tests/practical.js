import { createTrace, effect, subscriptions } from '../trace.js'
import { sync } from '../plugins/sync.js'
import { form } from '../plugins/form.js'

export async function checkPractical(report) {
  const before = subscriptions()
  const left = createTrace('left'), right = createTrace('right')
  let a, b, editor
  const dispose = effect(() => {
    a = left.store({ title: '草稿', status: '未提交' }, 'note')
    b = right.store({ title: '草稿' }, 'note')
    editor = form(a, { rules: { title: text => text.trim() ? '' : '不能为空' } })
  })
  try {
    editor.edit('title', ' ')
    if (editor.draft.valid || !editor.draft.dirty || a.title !== '草稿') throw Error('草稿校验或隔离失效')
    editor.edit('title', '左')
    left.tx('保存', () => Object.assign(a, editor.changes()))
    editor.reset()
    right.tx('保存', () => b.title = '右')
    left.undo()
    if (a.title !== '草稿' || b.title !== '右' || editor.read('title') !== '草稿' ||
      !left.history.canRedo || right.history.canRedo) throw Error('撤销栈或未修改字段互相干扰')
    report('表单校验、独立历史与草稿跟随撤销')

    const delayed = Promise.withResolvers()
    const older = sync(a, { status: '较早' }, () => delayed.promise)
    await sync(a, { status: '最新' }, async () => ({ status: '已确认' }))
    delayed.resolve({ status: '已过期' })
    await older
    if (a.status !== '已确认') throw Error('较早的响应覆盖了新确认')
    const failure = Promise.withResolvers()
    const pending = sync(a, { status: '发送中', title: '同时更新' }, () => failure.promise)
    if (a.status !== '发送中') throw Error('乐观更新没有立即显示')
    a.title = '等待期间又输入'
    const expected = Error('模拟断网')
    failure.reject(expected)
    await pending.catch(error => { if (error !== expected) throw error })
    if (a.status !== '已确认' || a.title !== '等待期间又输入' || left.history.undoCount)
      throw Error('请求失败覆盖了用户的新操作或干扰撤销')
    const controller = new AbortController()
    const cancelled = sync(a, { title: '保留这次输入', status: '暂存' },
      () => new Promise(() => {}), { signal: controller.signal })
    a.title = '改走'
    a.title = '保留这次输入'
    controller.abort()
    await cancelled.catch(error => { if (error.name !== 'AbortError') throw error })
    if (a.title !== '保留这次输入' || a.status !== '已确认')
      throw Error('同步取消覆盖了用户在同一轮里重新确认的输入')
    report('乱序确认、乐观更新、同轮取消和断网时按字段恢复')
  } finally { dispose() }
  if (subscriptions() !== before || left.history.canRedo || right.history.canUndo ||
      Object.keys(left.getStores()).length || Object.keys(right.getStores()).length)
    throw Error('编辑器卸载后仍有订阅、历史或登记状态')
  report('多编辑器卸载后清空订阅、历史和状态')
}
