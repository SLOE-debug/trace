# Trace

由 **Astra 6.3** 打造的原生浏览器前端微核。直接导入一个 ES 模块，用普通对象、原生 getter 和模板字符串开发界面。单文件内核 **4.5 KB**（压缩后再 gzip 为 4,603 B），零构建、零运行时依赖。

[联动沙盘](https://sloe-debug.github.io/trace/mesh/) · [Vue 3 与 SolidJS 对照](https://sloe-debug.github.io/trace/bench/duel/) · [在线游乐场](https://sloe-debug.github.io/trace/play/) · [工单工作台](https://sloe-debug.github.io/trace/) · [实战示例](https://sloe-debug.github.io/trace/lab/) · [性能测试](https://sloe-debug.github.io/trace/bench/) · [在 StackBlitz 运行](https://stackblitz.com/github/SLOE-debug/trace?startScript=dev) · [部署指南](DEPLOY.md)

| PulseBoard 演示 · 4.5 KB 内核 | 中文 | English |
| --- | --- | --- |
| 55 秒主片 | [观看主片](showcase/trace-showcase.mp4) | [Showcase](showcase/trace-showcase-en.mp4) |
| 20 秒快剪 | [观看快剪](showcase/trace-teaser-20s.mp4) | [Teaser](showcase/trace-teaser-20s-en.mp4) |

影片中的体积、插件和工作台内存采用 [12 月 18 日实测](docs/verification.md)。工作台实录和 SolidJS 对照沿用 12 月 14 日的记录，片中标有日期。

## 在本地运行

用普通静态 HTTP 服务打开 `index.html` 就能运行。页面直接加载 ES 模块，没有安装步骤、打包产物或第三方运行库。字体、图标和数据都来自本机。

在项目目录直接运行 `npm run dev` 或 `npm run preview`，无需安装任何包。也可以使用 Python 启动静态服务。

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

[工作台](http://127.0.0.1:4173/)　[实战示例](http://127.0.0.1:4173/lab/)　[游乐场](http://127.0.0.1:4173/play/)　[性能测试](http://127.0.0.1:4173/bench/)　[按需挂载版](http://127.0.0.1:4173/?virtual)　[浏览器实测报告](http://127.0.0.1:4173/bench/report/)　[功能与布局自检](http://127.0.0.1:4173/tests/)

在游乐场试试[原生计算属性](play/examples/start.js)、[精准选中](play/examples/list.js)、[动态 SVG 和错误恢复](play/examples/svg.js)或[断网回滚](play/examples/optimistic.js)。编辑停顿 200 毫秒后会重新运行，按 Ctrl / ⌘ + Enter 立即运行。Tab 缩进，Shift + Tab 减少缩进。每个示例保留本页内的编辑，刷新页面后还原。

预览使用仅允许脚本的隔离 iframe。页面读取本地模块，在预览内用导入映射提供 `trace` 和 `plugins/sync.js` 等名称。复制到普通页面时，可把这两个导入名分别换成相对路径 `./trace.js` 和 `./plugins/sync.js`，并准备一个 `<div id="app"></div>`。断网示例使用模拟服务。预览无法访问工作台的存储，跨标签页持久化请在实战页验证。

[实战接入指南](docs/practical.md) · [双向绑定与引用](docs/bind.md) · [同机复测](tests/chromium/vue/README.md) · [往期验收记录](docs/verification.md) · [类型声明](trace.d.ts) · [AI 编写与自检说明](llms.txt)

单独使用框架只需复制 `trace.js`。想试异步保存时，打开“实战示例”，点击“推进状态”。再勾选“模拟断网”，提交后马上填写备注。未确认的状态会恢复，备注会保留。切换标签页、重载草稿、独立撤销和局部错误恢复也可以在此页试用。

打开[联动沙盘](http://127.0.0.1:4173/mesh/)，试试一边编辑标题，一边看置顶、排期和表单同步。点击“数组变异连击”后按 Ctrl+Z 撤销、Ctrl+Y 重做。右上角会逐项比对原始数据、文本、控件、选项顺序和汇总。输入法合成或等待防抖时显示“输入中”，发现差异会点明位置。

[Trace、Vue 3 和 Vue + Pinia 的同机实测](http://127.0.0.1:4173/bench/duel/)同时展示 DOM 写入、按帧编号确认的呈现时间、JS 堆和模块体积。可以切换中位数、P95，查阅[完整对比表和瓶颈分析](bench/duel/RESULTS.md)，下载[逐轮读数](bench/duel/observations.json)或运行[独立复测脚本](tests/chromium/vue/README.md)。[冷挂载对照](https://sloe-debug.github.io/trace/bench/duel/#cold)分别提供系统默认调度、限定性能核时的新旧版 Trace 和 Vue 读数。前十个场景另列 Trace 原生行的耗时。点选行可查看布局、绘制和 CPU 火焰图。历史 SolidJS 对照单独标明测试范围。

### 试用工作台

每次加载都会重新生成 1,000 条可编辑工单。数据只在当前页面内存中保留。窗口宽于 1240 像素时默认选中最新工单。1080 至 1240 像素先显示列表，点击工单后在右侧浮出详情，关闭即可查看全部列。

1. 点击一行的状态或优先级。只有发生变化的行会短暂闪蓝，顶栏指标即时更新。紧急待办统计所有尚未完成的紧急工单。
2. 在详情里改标题和工时。保存前，列表和撤销次数保持原值。保存后，一次撤销即可还原这次提交的全部字段。
3. 点击表头或使用左栏排序。输入关键词后等待 120 毫秒，列表会按编号、标题、负责人和标签检索。改变筛选时会清空勾选，防止误删不可见的工单。
4. 勾选多条工单，在底部批量完成或删除。每次批量操作只占一个撤销位置。
5. 展开底部的“状态追踪”，再点击“模拟事务失败回滚”。测试会实际修改状态和工时并抛出异常。抽屉会显示尝试写入的值和恢复后的值，撤销次数保持不变。

| 快捷键 | 操作 |
| --- | --- |
| `/` | 定位到搜索框 |
| `Ctrl+Z` | 撤销业务事务 |
| `Ctrl+Y` | 重做业务事务 |

### 两种列表模式

默认版把 1,000 个工单行全部挂到页面。浏览器只为视口附近的行布局，上下两段留出与屏外工单等高的滚动空间。1440 × 900、抽屉折叠时，实测有 20 行参与布局。工单的编号固定，按 `raw(item).id` 匹配行可省去对每个编号的订阅。首次挂载共 6,066 个活跃订阅，卸载后为 0。重排仍保持完整 DOM 顺序，每张工单跟着自己的节点移动。顶栏与侧栏用 `selector` 共享同一份汇总，详见[工作台实测与卸载记录](docs/verification.md)。

[按需挂载版](http://127.0.0.1:4173/?virtual)保留全部工单数据，只为视口附近的工单创建节点，同尺寸实测挂载 26 行。离开缓冲区的工单会卸载，返回时从状态重新建立。勾选、当前工单、编辑草稿和业务历史在行外保存。两个链接各自加载独立数据，刷新不会持久化编辑。

两种模式都使用 48 像素固定行高。滚动区域内保留原生表格、列标题和行号语义。屏外行不进入当前布局，浏览器页内查找、复制整表和屏幕阅读器逐行浏览会受限。要搜索全部数据，请使用左侧搜索框。需要所有行都参与原生布局时，调用 `start(host)` 即可省去视口插件。

### 使用微核

把 `trace.js` 放进静态站点。下面的模块使用一个已经存在的 `<div id="app"></div>`。内核、业务应用、可选插件和测试相互独立，运行不需要生成产物。

```js
import { store, tx, html, each, selector, mount, history, undo } from './trace.js'

const unmount = mount(document.querySelector('#app'), () => {
  const board = store({
    current: null,
    items: [{ id: 1, title: '校对报表', done: false }],
    get remaining() { return this.items.filter(item => !item.done).length }
  }, 'board')
  const current = selector(() => board.current)

  return html`
    <h1>待办 ${() => board.remaining}</h1>
    ${each(() => board.items, item => item.id, item => html`
      <label data-id=${item.id} ?data-current=${() => current(item.id)}
        @click=${() => { board.current = item.id }}>
        <input type="checkbox" .checked=${() => item.done}
          @change=${e => tx('切换完成状态', () => { item.done = e.target.checked })}>
        ${() => item.title}
      </label>`)}
    <button ?disabled=${() => !history.canUndo} @click=${undo}>撤销</button>`
})

// 视图退出时调用 unmount()
```

| 原语 | 行为 |
| --- | --- |
| `store(initial, name)` | 懒代理普通对象和数组。原生 getter 按需计算并共享缓存。原生容器、函数和 DOM 节点保留原对象，修改其内部内容不产生代理写入。 |
| `tx(label, fn)` | 同步事务。成功后进入历史，异常时逆序回滚并原样抛出。嵌套成功合入外层，内层失败可单独回滚。需要乐观保存时，在事务外调用独立的 `sync` 插件。 |
| `effect(fn)` | 立即执行并追踪同步读取。返回停止函数。回调返回的清理函数会在重跑前和销毁时执行。 |
| `html` | 首次解析时记录插值位置和绑定类型，后续克隆直接按路径找节点。非函数值只写一次。动态文本写入文本节点。属性既能绑定完整值，也能在引号内混合多个值。内联 SVG 和嵌套图形保留命名空间。`?` 表示布尔属性，`.` 表示 DOM 属性，`@` 表示事件。 |
| `each(getList, keyFn, renderItem)` | `keyFn(item, index)` 返回唯一键。稳定对象直接传入渲染函数。先跳过两端，再按最长递增子序列移动中间的行。只在确有旧键离开时检查移除项。同键换对象会在相同模板上重新绑定。渲染函数也可返回单个真实元素，见[固定列示例](bench/row.js)。 |
| `selector(getVal)` | 返回一个判断是否选中的函数。每个值独立订阅，切换只通知旧值和新值，最后一个订阅者离开后停止监听。 |
| `mount(container, viewFn)` | 建立根作用域并返回卸载函数。根、条件分支和列表项都会清理名下的监听、订阅及局部状态。 |

模板里的 `ref=${el => el.focus()}` 在节点插入后运行一次，可以返回清理函数。`boundary(render, fallback)` 把渲染错误限制在本区域。`createTrace('left')` 创建独立编辑器，同一域内使用它自己的 `store`、`tx`、`history`、`undo` 和 `redo`。详见 [示例和适用范围](docs/practical.md)。

### 文本与数组的更新范围

普通标题直接写成 `<span>${() => row.title}</span>`。每次执行绑定只求值一次。模板用现有的绑定数组暂存这次读取的来源与键，普通文本把依赖交给所在行，不单独创建分支对象或依赖集合。只有返回子视图或登记清理操作时才保留独立作用域。相邻字段变化时，正在编辑的子表单可以保留焦点和输入值。

`for…of`、`values`、`filter`、`map`、`reduce`、`forEach`、`some`、`every` 和 `find` 对数组元素及其顺序使用一个迭代键。新增、删除、替换、重排或改长度会让遍历重新计算。即使 `some` 或 `find` 提前命中，替换后面的元素也会触发重算。回调只追踪实际读到的对象字段。单独读取 `rows[0]` 的观察者仍只关心该位置。可查看[依赖键测试](tests/collection.test.mjs)、[浏览器七项对照](https://sloe-debug.github.io/trace/bench/duel/#arrays)和[逐轮数据](bench/pulse/arrays.json)。

同一个观察者重复读取同一对象的同一字段时，依赖中只记一次。少量字段直接在数组里查重。像 `Object.values(board.items)` 这样读取很多字段的情况，到第 32 个不同的键时，内核会把这条依赖中的键转入可复用的 `Set`，避免在长数组里反复扫描。

[真实模板](tests/chromium/vue/trace-view.js)和[四列对照](https://sloe-debug.github.io/trace/bench/duel/#cold)使用同样的普通写法。属性写入与手写原生行单列展示。

### 共享引用与双向绑定

把同一个成员、卡片或数组放进多个容器，修改任何一个代理，所有读过对应字段的组件都会更新。每个容器仍独立记录写入路径。要一次撤销跨面板操作，让三个容器属于同一个 `createTrace()`。直接改原始数据会绕过通知。

```js
import { html, mount, store } from './trace.js'
import { bind } from './plugins/bind.js'

const ticket = { title: '核对明细', tags: ['设计'] }
const board = store({ cards: [ticket] }, 'board')
const editor = store({ current: ticket }, 'editor')
const title = bind(() => editor.current, 'title', { tx: '修改标题' })
const tags = bind(() => editor.current, 'tags')
const mirror = html`<input ref=${title}>
  <label><input type="checkbox" value="设计" ref=${tags}>设计</label>
  <output>${() => board.cards[0].title}</output>`
const stop = mount(document.querySelector('#app'), () => mirror)
```

`bind` 复用 `ref`，独立于内核。支持文本、数字、滑块、单选、多选、动态成员列表和可编辑文本。可选去空格、延迟提交、防抖及独立事务。详见[完整绑定示例](docs/bind.md)和[实战卡片](https://sloe-debug.github.io/trace/lab/#bindings)。

### 选择列表键

列表从空变为非空时一次性插入整批行。模板仅在首次使用时记录绑定位置，克隆时按相对位置移动游标。绑定文本的函数应只读取数据，避免在其中做写入或请求。同一模板中的其他字段更新时，函数也可能再次执行。

- `each(read, item => item.id, render)` 让节点跟随工单。浏览器支持 `moveBefore` 时原子移动已挂载的同级节点，能保留焦点和选区。新建节点和不支持该方法的浏览器使用 `before`。后者仍复用节点，移动时浏览器可能重置焦点。
- `each(read, (_, index) => index, render)` 让节点固定在位置上。同一模板交换数据时，只重绑变化的位置。适合只读排名等按位置呈现的内容。行内未绑定的输入、焦点等也会留在原位置，工单编辑默认按编号复用。
- 可选的 `plugins/row-window.js` 用 `rowWindow({ virtual, height: 48, overscan: 5 })` 创建单个表体的控制器。`rows(read, key, render)` 替代该表体内的 `each`，挂载后调用 `attach(tbody)`，筛选后可调用 `reset()`。`table` 直接放在滚动容器内，使用 `thead`、`tbody`、`row-grid` 类和 `plugins/row-window.css`，列宽由 `--columns` 指定。固定行高应与 `height` 一致。清理作用域会释放尺寸观察器和滚动监听。应用例子见 [main.js](main.js) 和 [工单表格](app/table.js)。

### 撤销与追踪

`history.limit` 默认值为 100，撤销和重做合计最多保留 100 步。可以直接写 `history.limit = 30`。缩小时优先保留最近的撤销步骤，剩余容量留给下一步重做。设为 0 会清空历史，事务失败仍可回滚。

- `undo()`、`redo()` 操作业务历史。可在绑定中读取 `history.canUndo`、`history.canRedo`、`history.undoCount`、`history.redoCount` 和 `history.entries`。事务外的写入仍会批量更新和追踪，不占用撤销位置。
- `onTrace((record, stats) => …)` 返回取消订阅函数。每条记录有 `origin`、`id`、`label`、`timestamp`、`type` 和 `patches`。每个补丁提供 `path`、`oldVal`、`newVal`。类型包括 `tx`、`write`、`undo`、`redo`、`rollback`。没有监听者的普通写入跳过路径和快照。普通写入用字段路径作为记录标签，面板显示“直接修改”。
- `getStores()` 返回当前登记的数据快照，不执行计算属性。工单按编号索引，`board.items.12.status` 在不同排序下都指向第 12 号工单。
- `subscriptions()` 和 `stats.subscriptions` 统计实际的订阅关系。同一读取者对同一来源只保留一个订阅槽，槽里记录实际读取的字段。同一个模板的动态文本和属性共用一次追踪。刷新时只写入值有变化的绑定，保留用户正在编辑的内容。计算属性缓存求值结果，并把实际读取的字段转给各个读取者。卸载时解除对应订阅。
- 抽屉初始显示挂载耗时。之后 `stats.ms` 计量微任务中执行响应式更新和 DOM 写入的时间，不包含浏览器后续的布局、绘制或抽屉自身的渲染。抽屉保留最近 2,048 条明细，清空明细不改变历史。
- 禁用抽屉时，去掉 `trace-inspector.js` 的导入和相关回调，调用 `start(host, undefined, rowWindow())` 即可保留视口优化。

### 在浏览器里跑分

从追踪抽屉点“性能测试”，或打开 [bench/](http://127.0.0.1:4173/bench/)。可以一键运行全部 9 项，也能单独重跑。前 7 项全量挂载，最后两项分别对 1,000 和 100,000 条编号执行完整倒序，并核对视口数据。页面使用独立的表格和状态，操作不会修改工作台的工单。

- 默认每项测一次。勾选“每项跑 5 轮，取中位数”时，更新耗时和下帧回调分别取中位数。其余数据取自更新耗时排第 3 的那一轮。悬停在耗时上可以查看 5 次原始读数。
- 从状态写入或挂载开始，计到本次微任务完成 DOM 更新。准备、校验与卸载排除在外。“下帧回调”是写入后到下一次 `requestAnimationFrame` 回调的时长。实际呈现时刻由 [Chromium 跟踪脚本](tests/chromium/README.md) 通过帧编号核对。测试期间请保持页面在前台。
- 两个重排场景会用 `MutationObserver` 计数。交换第 2 和第 999 行应移动 2 行，整表倒序应移动 999 行。局部修改、选中、交换和倒序都逐行检查节点身份。
- 堆读数取自 `performance.memory.usedJSHeapSize`，以 MiB 显示。浏览器没有提供该值时显示“未提供”。垃圾回收会影响读数。清空行后列表仍在监听数据源，根卸载后订阅数必须回到测试前。
- [查看 Chromium 管线拆解、SolidJS 对照与内存记录](bench/RESULTS.md)。页面每次都实际运行，文档中的数字不会预填进页面。

### 验证

[打开独立自检页](http://127.0.0.1:4173/tests/) 并点击“开始自检”，即可在隔离的 DOM 中检查节点身份、绑定清理、焦点及选区、1,000 行全量重排、10 万条按需挂载、草稿、批量操作和失败回滚。点击“检查抽屉与表单布局”可在浏览器中单独测量 1440 × 900 和 1440 × 520 下的下拉框、搜索框及左右栏，并检查 1080 至 1241 像素的工时列。自检页提供可等待的 `runChecks('all')`，返回成功标记、检查名称、订阅基线、结束值和耗时。详见 [llms.txt](llms.txt)。

以下状态测试与公开数据复算仅需 Node.js。另有[可选无头浏览器检查](tests/chromium/README.md)，可复测双标签页、浏览器离线和卸载。

```powershell
node --test tests/*.test.mjs
node tests/chromium/vue/check.mjs
node tests/chromium/arrays.mjs --check
```

体积测量单独使用项目外的 Terser 5.51.4。测量脚本只在内存中压缩，不改源码，也不参与运行。传入本机测量工具的入口路径即可复测。

```powershell
node tests/size.mjs "D:\tools\node_modules\terser\main.js"
node tests/size.mjs "D:\tools\node_modules\terser\main.js" --hard
```

内核实测 **4.5 KB**（4,603 B）。使用 `minify(source, { module: true })` 后按 gzip 级别 9 压缩。页面与影片中的 KB 按 1,024 B 换算，保留一位小数。直接对可读内核源码做 gzip 为 8,738 B。

默认和 `--hard` 检查统一采用 **5 KiB**（5,120 B）的内核预算，当前剩余 517 B。检查按精确字节数判定，超出 1 B 就失败。脚本同时检查内核是否独立，以及各插件是否符合各自的体积限制。

| 文件 | 压缩后再 gzip | 作用 |
| --- | ---: | --- |
| `trace.js` | **4.5 KB**（4,603 B） | 独立内核，预算 5 KiB，剩余 517 B |
| `plugins/bind.js` | 1,427 B | 双向绑定、动态选项与输入法保护 |
| `plugins/sync.js` | 837 B | 异步乐观更新和按字段回滚 |
| `plugins/persist.js` | 959 B | 本机保存和跨标签页同步 |
| `plugins/router.js` | 466 B | 双向 URL 参数和浏览历史 |
| `plugins/form.js` | 417 B | 文本草稿和字段校验 |

内核加表中五个插件合计 **8,709 B**。直接给可读文件做 gzip 合计 **14,654 B**。详见[逐文件体积和对照组](https://sloe-debug.github.io/trace/bench/duel/#packages)。

类型检查只需单独的 TypeScript 工具，页面运行时无需安装。下例同时验证普通 JS 和 TS 的编辑器提示。

```powershell
tsc --strict --noEmit --allowJs --checkJs --module esnext --moduleResolution bundler --target esnext --lib esnext,dom tests/types.js tests/types.ts
```

普通静态服务直接提供可读源码，网络面板实际传输量会随服务端压缩设置而变化。
