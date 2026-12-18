# 在多个面板编辑同一份数据

[联动沙盘](../mesh/) · [实战卡片](../lab/#bindings) · [绑定插件](../plugins/bind.js) · [类型声明](../plugins/bind.d.ts)

下面的模块放在项目根目录，页面中准备一个 `<main></main>`。两个状态容器和成员列表共享引用。一处改名，另外两个输入区跟着更新。在同一撤销域内，编辑、数组重排和选中成员都能逐步撤销。

```js
import { createTrace, html, each, mount } from './trace.js'
import { bind } from './plugins/bind.js'

const pane = createTrace('编辑')
const stop = mount(document.querySelector('main'), () => {
  const members = [{ id: 1, name: '周晴' }, { id: 2, name: '方宁' }]
  const item = { title: '确认交付', owner: members[0], tags: ['验收'] }
  const board = pane.store({ members, items: [item] }, '看板')
  const editor = pane.store({ current: item }, '编辑器')
  const field = key => bind(() => editor.current, key, {
    tx: '编辑字段', transaction: pane.tx
  })
  return html`<input ref=${field('title')}>
    <div contenteditable="plaintext-only" ref=${field('title')}></div>
    <output>${() => board.items[0].title}</output>
    <label><input type="checkbox" value="验收" ref=${field('tags')}>验收</label>
    <select multiple ref=${field('tags')}><option>验收</option><option>设计</option></select>
    <select ref=${field('owner')}>
      ${each(() => board.members, m => m.id, m =>
        html`<option .item=${m}>${() => m.name}</option>`)}
    </select>
    <button @click=${() => pane.tx('反转成员', () => board.members.reverse())}>反转</button>
    <button @click=${pane.undo} ?disabled=${() => !pane.history.canUndo}>撤销</button>`
})
// 离开页面时调用 stop()
```

## 选择绑定方式

| 需求 | 用法 |
| --- | --- |
| 普通文本、备注、可编辑标题 | `bind(model, 'title')`。可编辑区只读写纯文本，推荐 `contenteditable="plaintext-only"` |
| 切换正在编辑的对象 | `bind(() => editor.current, 'title')`。切换时取消旧对象的待提交输入 |
| 数字、滑块 | `number`、`range` 默认转数字，空数值为 `null`。文本框可指定 `{ number: true }` |
| 单复选框 | 绑定布尔值，写入 `checked` |
| 多复选框、多选列表 | 绑定数组，原地修改以保留其他入口的数组引用。字符串使用 `value` |
| 单选组、下拉框 | 绑定字符串或数字。对象选项写 `.item=${member}`。不同数据副本按业务键比对时用 `{ by: m => m.id }` |
| 输入停顿后提交 | `{ debounce: 240 }` 等待 240 毫秒，失焦或 change 事件会立即提交 |
| 去空格或延迟 | `{ trim: true, lazy: true }` 在失焦或 change 时去掉两端空格。lazy 优先于防抖 |
| 记录业务历史 | `{ tx: '更改标题' }`，默认使用全局事务。指定域时同时传入 `transaction: pane.tx`。不传 tx 的绑定直接写入，不会进历史 |

输入法合成时保留正在编辑的文本。模型写回会比较原值，输入框或可编辑区取得焦点时尽量保持原选区。`isEditing(el)` 只表示尚有未提交的输入。需要把整张表单合成一个历史步骤时，先绑定到局部草稿，保存时再用一次事务提交。

动态下拉框可以先写入选中值，再异步填充选项。每个 `select` 的观察器只监听自己的选项，卸载时独立断开。直接调用绑定函数挂载时，请保留并调用返回的清理函数。通过模板 `ref` 挂载时由模板自动清理。批量测试见[下拉框绑定检查](../tests/chromium/selects.mjs)。

## 引用、撤销与数组

- 把同一个原始对象或代理放进多个 `store`。按原始对象共享依赖，代理身份和写入路径归各自容器。`raw(proxy)` 可用于身份比较。请通过代理写入，直接写原始对象不会产生通知。
- 同一个容器里的多个别名可能返回同一个代理。需要指定日志路径时用完整路径写入，例如 `board.items[0].title = value`。保留的别名按最近访问位置记录。跨入口搬移后，如旧链已断，会从当前容器重新寻找位置。若对象已经脱离该容器，路径内用 `?` 提示。
- 不同 `createTrace` 域可以看见同一对象的变化，撤销栈相互独立。一次业务操作需要跨多个容器整体撤销时，这些容器共用一个域。网络请求用 `sync`，同一个原始对象的同一字段共享一条并发记录。
- `indexOf`、`lastIndexOf` 和 `includes` 接受同一对象的原始值或代理。删除前先检查返回位置是否小于零。`delete rows[i]` 留下空洞，`splice(i, 1)` 会移动后续项。截断会记录删除的槽位，还原时保留空洞和显式的 `undefined`。
- `each` 要求键唯一。列表存在重复引用时可为每个出现位置单独分配业务键。若视图状态应留在原位置，使用 `(_, i) => i`，并在渲染函数中处理空值。
