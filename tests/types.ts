// Compile only with --noEmit. The browser does not consume this file.
import {
  type Ref, type Template, type TraceRecord, boundary, createTrace, each, effect,
  getStores, history, html, isolate, mount, onTrace, own, raw, selector, store, tx
} from '../trace.js'
import { rowWindow } from '../plugins/row-window.js'
import { persist } from '../plugins/persist.js'
import { router } from '../plugins/router.js'
import { form } from '../plugins/form.js'
import { sync } from '../plugins/sync.js'
import { bind, isEditing } from '../plugins/bind.js'
import { inspect } from '../trace-inspector.js'

const model = store({
  current: 1, rows: [{ id: 1, label: '甲', tags: ['A'] }],
  get count(): number { return this.rows.length }
})
const label: string = model.rows[0].label
const originalLabel: string = raw(model.rows[0]).label
// @ts-expect-error 嵌套字段保留类型
model.rows[0].label = 2
// @ts-expect-error 原生 getter 只读
model.count = 2
const n: number = tx('取值', () => model.count)
// @ts-expect-error 事务必须同步
tx('不能异步', async () => 1)
const pane = createTrace('one')
const row = pane.store(model.rows[0])
const stop = effect(() => {
  void pane.history.undoCount
  return () => { void label }
})
own(stop)
isolate(() => model.current)
const current = selector(() => model.current)
// @ts-expect-error 选中值类型必须一致
current('1')
const field: Ref<HTMLInputElement> = el => { el.select() }
const item = (entry: typeof row) => html`<div ?selected=${() => current(entry.id)}>
  <button @click=${e => e.preventDefault()}>${() => entry.label}</button>
  <input ref=${field}>
</div>`
const view: Template = html`<section>
  ${each(() => model.rows, (row, index) => row.id + index, item)}
  ${boundary(() => '内容', error => String(error))}
</section>`
rowWindow().rows(() => model.rows, item => item.id, item)
each(() => model.rows, item => item.id, item => {
  const cell = document.createElement('div')
  effect(() => { cell.textContent = item.label })
  return cell
})
mount(document.body, () => view)
inspect(document.querySelector('footer')!, 20)
const rec: TraceRecord | undefined = history.nextRedo
onTrace((record, stats) => {
  const ms: number = stats.ms
  // @ts-expect-error 追踪快照只读
  record.patches[0].path = 'bad'
})
// @ts-expect-error 快照只读
getStores().model = null
const editor = form(row, {
  fields: ['label', 'tags'], format: { tags: tags => tags.join(',') },
  rules: { label: (text, read) => text || read('tags') ? '' : '必填' }
})
const tags: string = editor.changes(true).tags
// @ts-expect-error 限定表单可见字段
editor.edit('id', '8')
const draft = form(row, { rules: { label: text => text ? '' : '必填' } })
draft.read('tags')
const { route } = router()
route.query.filter = ['甲', '乙']
route.query.page = '2'
// @ts-expect-error 参数应当是字符串
route.query.page = 3
persist(row, 'row', { indexed: true, fields: ['label'] }).dispose()
// @ts-expect-error 身份字段名称写错
persist(row, 'row', { fields: ['uuid'] })
const result = await sync(row, { label: '乙' }, async (patch, signal) => {
  signal.throwIfAborted()
  return { label: patch.label.trim() }
})
result.label.toUpperCase()
await sync(row, { label }, () => {})
// @ts-expect-error 工单标识只能是数字
sync(row, { id: '坏值' }, async () => {})
// @ts-expect-error 未定义字段
sync(row, { other: 1 }, async () => {})

const labelBinding: Ref<HTMLInputElement> = bind(() => row, 'label', {
  tx: '更改标题', transaction: pane.tx, debounce: 120, trim: true
})
html`<input ref=${labelBinding}><select multiple ref=${bind(row, 'tags', { by: tag => tag.toUpperCase() })}></select>`
bind({ owner: row }, 'owner', { by: item => item.id })
bind(model, 'current', { number: true })
const editing: boolean = isEditing(document.body)
// @ts-expect-error 不存在的字段
bind(row, 'missing')
// @ts-expect-error 多选标签的元素为字符串
bind(row, 'tags', { by: tag => tag.id })
// @ts-expect-error 防抖间隔必须是数字
bind(row, 'label', { debounce: true })
