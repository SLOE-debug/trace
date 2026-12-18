# 接入 Trace

浏览器直接加载 [trace.js](../trace.js)。内核没有依赖，也不需要生成文件。把 [trace.d.ts](../trace.d.ts) 放在同一目录，可以在编辑器中获得普通 JavaScript 的类型提示。插件也各有一个同名声明文件。

编辑共享模型时，参阅[双向绑定和跨面板撤销](bind.md)。只在用户按下保存后提交的场景仍可使用下方的本地表单草稿。

[打开可操作示例](http://127.0.0.1:4173/lab/) · [AI 使用说明](../llms.txt) · [工作台](http://127.0.0.1:4173/)

## 模板、原生 SVG 和挂载

以下代码假设页面有一个 `<div id="app"></div>`。示例中的引用路径相对站点根目录。

```js
import { html, mount, store, boundary } from './trace.js'

const dispose = mount(document.querySelector('#app'), () => {
  const state = store({ radius: 12, width: 120, open: true })
  const focus = input => {
    input.focus()
    return () => { /* 在这里释放由第三方库创建的资源 */ }
  }
  return html`
    <input ref=${focus} type="range" min="2" max="20" .value=${() => state.radius}
      @input=${event => state.radius = event.target.valueAsNumber}>
    <section class="card ${() => state.open ? 'open' : ''} r-${() => state.radius}"
      style="width: ${() => state.width}px">
      ${boundary(() => html`<svg viewBox="0 0 48 48">
        <g>${() => state.open
          ? html`<circle cx="24" cy="24" r=${() => state.radius} fill="currentColor"/>`
          : null}</g>
      </svg>`, error => html`<p>${String(error)}</p>`)}
    </section>`
})
```

- 混合属性请加引号。多个值会按顺序拼接为文本，`null` 和 `undefined` 对应空串。完整值绑定保留原类型，普通属性收到空值会移除。布尔属性、事件和 `ref` 请使用完整值。
- 模板字符串只包含静态结构。普通动态内容写入文本节点。属性名、标签名和 HTML 结构不能由动态值生成。对外部输入不要使用 `.innerHTML`，链接地址也应自行检查。
- 第一次解析会缓存每个绑定的位置。HTML 和 SVG 各用一份缓存。直接写 `<svg>` 和在 SVG 内投影子模板都能创建真正的 SVG 节点，`foreignObject` 内部可以放 HTML。
- `ref` 在节点插入后由微任务调用。读取状态不会反复调用挂载函数。可以返回清理函数。如果挂载后立刻卸载，尚未执行的回调会取消。
- `boundary(render, fallback)` 捕获其子树初次渲染、同步更新和挂载回调中的错误。它清理失败分支，保留其他区域。回退视图再失败时交给外层边界。事件回调和异步请求仍由调用者捕获。重建边界即可重试，见 [预览恢复示例](../lab/editors.js)。
- `own(cleanup)` 把额外资源登记在当前同步作用域。事件回调、计时器和 `await` 后的代码没有隐式挂载作用域。要在这些地方取消请求，请在挂载时注册控制器。

## 各自可撤销的编辑器

```js
import { createTrace, onTrace } from './trace.js'

const left = createTrace('左侧')
const right = createTrace('右侧')
const a = left.store({ text: '' }, 'note')
const b = right.store({ text: '' }, 'note')
const off = onTrace(record => console.log(record.origin, record.patches))
left.tx('修改左侧', () => { a.text = '甲' })
right.tx('修改右侧', () => { b.text = '乙' })
left.undo() // a.text 是空串，b.text 仍为乙
```

同一域的 `store` 和 `tx` 要配套使用。两个域可以使用相同的状态名，各有自己的 `history.limit`、`history.entries`、`undo()`、`redo()` 和 `getStores()`。没有显式创建域时，内核导出的同名函数使用默认域。

域之间共享微任务队列和只读 `onTrace` 监听。监听器可按 `record.origin` 区分来源。未命名域的来源是 `undefined`。监听器返回的 `off()` 可以手动停止。在视图内创建状态、注册监听，视图卸载时会自动释放，同时从相应的历史中移除涉及这些局部状态的事务。

## 乐观保存

[打开并排对照](http://127.0.0.1:4173/lab/) 后点击“推进状态”，本页先更新，约 1.2 秒后模拟服务端确认。勾上“模拟断网”再操作，在等待时输入备注，能看到状态恢复且备注保留。“连续提交两次”会让第二次请求提前完成。

[模拟服务](../lab/server.js) 是本地内存实现，分别记录每个字段最后接受的请求序号。示例不会向外部服务器发送数据。对接自己的接口时，替换发送函数即可。

```js
import { sync } from './plugins/sync.js'

async function save(item, title, signal) {
  try {
    await sync(item, { title }, async (patch, requestSignal) => {
      const response = await fetch('/api/tickets/' + item.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        signal: requestSignal
      })
      if (!response.ok) throw Error('保存失败')
      if (response.status !== 204) return response.json()
    }, { signal })
    return '保存完成'
  } catch (error) {
    return error.name === 'AbortError' ? '已取消' : '保存失败，已恢复未确认的修改'
  }
}
```

- `sync(target, patch, send, options)` 会立刻写入状态，再调用 `send(patch, signal)`。正常返回表示确认，也可以返回服务器规范化后的部分字段。只有原补丁中的字段会被采纳。抛出或拒绝表示失败。返回的 Promise 把结果或错误交给调用方。
- 按目标对象和直接字段分别记录待确认的改动。同一个字段连续编辑时，较早的确认不会冲掉较新的输入。较新的请求失败后回到最近仍有效的值。期间直接修改了同一字段时，旧请求会放弃回写。不同字段独立恢复。
- 请用普通对象的可写数据字段。要更新 `item.details.title`，传 `sync(item.details, { title }, send)`。替换一个对象时会把该字段视作整体。回滚不能撤回已经发生的服务端操作，真正的并发写入还需要服务端版本校验。
- 即时回显、确认和失败恢复均为普通写入，不占用业务撤销栈。`tx` 只负责同步事务。请在 `tx` 外调用 `sync`，涉及长期等待时单独处理保存状态。
- 卸载时会取消在该作用域内同步发起的请求。若从点击事件中发起，请在挂载时建立 `AbortController`，通过 `own(() => controller.abort())` 注册清理，向 `sync` 传入 `{ signal: controller.signal }`。见 [工单示例](../lab/optimistic.js)。

## 持久化和跨页同步

```js
import { store } from './trace.js'
import { persist } from './plugins/persist.js'

const draft = store({ title: '', tags: [], transient: false })
const link = persist(draft, 'editor:v1', {
  indexed: true,
  fields: ['title', 'tags'],
  onError: error => console.error('保存草稿失败', error)
})
await link.ready
draft.title = '本周排班'
await link.flush()
```

`persist(state, key)` 默认使用 localStorage。`indexed: true` 使用 IndexedDB，并在写入提交后通过 BroadcastChannel 通知其他标签页重新读取。两种存储相互独立。只有同源、使用同一存储和同一键的页面会同步。

- 没有存档时保存初始内容。恢复完成前的本地输入优先。若业务要求先加载再编辑，可等待 `ready`。`flush()` 会采集最新状态并等待已有写队列。存储错误通过 `onError` 报告，排除原因后可再次调用 `flush()` 重试。
- 可使用 `fields` 白名单。缺省时同步可枚举的自有数据字段，顶层 getter 不会写进存档。只适用于可序列化的 JSON 对象。避免循环引用、函数、日期实例、密钥和敏感信息。升级数据结构时建议使用版本化的键。
- 每次保存一份完整文档，冲突按最后写入生效。不同用户同时修改同一份文档时没有逐字段合并。`dispose()` 停止监听并提交最后一笔改动。关闭页面前需要等待写入的场景，应主动等待 `flush()`。

## 路由和表单

```js
import { router } from './plugins/router.js'
import { form } from './plugins/form.js'
import { store, tx } from './trace.js'

const { route, dispose } = router()
route.query.status = '待处理'
route.query.tag = ['导出', '财务']
delete route.query.status
route.hash = '#editor'

const item = store({ title: '校对', hours: 1 })
const editor = form(item, {
  rules: {
    title: value => value.trim() ? '' : '标题不能为空',
    hours: value => Number(value) > 0 ? '' : '工时须大于零'
  }
})
editor.edit('hours', '2')
if (editor.draft.valid && editor.draft.dirty) {
  const values = editor.changes()
  const next = 'hours' in values ? { ...values, hours: Number(values.hours) } : values
  tx('保存', () => Object.assign(item, next))
  editor.reset()
}
```

- 路由参数为字符串，重复键为数组。`route.path` 为路径，`route.hash` 带 `#`。默认写入新的浏览记录。`router({ replace: true })` 替换当前记录。前进、后退与锚点变化会同步回状态。纯静态站点应优先使用查询参数或锚点，刷新不存在的路径会由静态服务返回 404。
- 表单只保存局部输入过的字段。`read(field)` 获取当前文本，未改字段跟随原对象。`format` 可以按字段指定转成文本的函数。校验函数接收 `(text, read)`，返回空串或不返回表示通过。错误可从 `draft.errors` 读取。
- `changes()` 返回已修改字段的文本，`changes(true)` 返回所有选择的字段。数字转换、标签去重和提交由业务层决定，见 [工作台草稿](../app/draft.js)。
