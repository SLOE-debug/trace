// @ts-check
// Optional editor check of plain JavaScript. No compilation is needed to run Trace.
import { html, each, store, tx, createTrace } from '../trace.js'
import { form } from '../plugins/form.js'
import { sync } from '../plugins/sync.js'

const editor = createTrace('JS')
const task = editor.store({ title: '测试', hours: 4 })
const state = store({ tasks: [task], get count() { return this.tasks.length } })
const draft = form(task, { rules: { title: value => value ? '' : '请输入标题' } })
draft.edit('title', '完成')
function negativeCases() {
  // @ts-expect-error 嵌套对象缺少这个字段
  state.tasks[0].hourse = 1
  // @ts-expect-error 修改 getter 会报错
  state.count = 1
  // @ts-expect-error 异步函数不能传给同步事务
  tx('测试', async () => {})
}
export const render = () => html`<main>${() => state.count}
  ${each(() => state.tasks, t => t.title, t => html`<span>${() => t.hours.toFixed(1)}</span>`)}
</main>`
export const save = () => sync(task, { hours: 8 }, async patch => ({ hours: patch.hours + 1 }))
