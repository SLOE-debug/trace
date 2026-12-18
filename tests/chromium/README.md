# 复测 Chromium

工作台、跑分页和自检页直接用静态服务打开。本目录用于采集浏览器管线和跨框架对照，站点不会加载这里的驱动或对照库。

最新的 [Vue 3 生产版对照与复现步骤](vue/README.md)使用独立的测试环境。下文同时保留早期 SolidJS 和渲染专项的采集方法。

## 环境

本次使用 Windows 上的 Node 24.13.0、Playwright Core 1.64.1、Chrome 159.0.8154.59 和 Chromium 156.0.8078.4。脚本启动一次性无头实例，1440 × 900、设备像素比 1、中文环境、默认 CPU 速度。关闭脚本时退出对应实例。没有连接个人浏览器配置。下面的示例路径应指向本机已有的外部测试工具。

在项目目录用一个终端启动普通静态服务。

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

功能复测可以在另一个终端单独运行。下面的命令只启动隔离的无头浏览器，不连接正在使用的浏览器。离线开关只影响测试上下文。

```powershell
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$driver = 'D:\tools\node_modules\playwright-core\index.mjs'
node tests/chromium/checks.mjs $chrome $driver
node tests/chromium/navigation.mjs $chrome $driver
node tests/chromium/mesh.mjs $chrome $driver
node tests/chromium/cold.mjs $chrome $driver
node tests/chromium/selects.mjs $chrome $driver
node tests/chromium/arrays.mjs $chrome $driver
node tests/chromium/duel.mjs $chrome $driver
node tests/chromium/play.mjs $chrome $driver
node tests/chromium/examples.mjs $chrome $driver
node tests/chromium/storage.mjs $chrome $driver
node tests/chromium/practical.mjs $chrome $driver
```

默认地址为 `http://127.0.0.1:4173/`。将环境变量 `TRACE_BASE` 设为完整站点路径即可复测子目录，包括结尾的目录名。

- `checks.mjs` 运行全部页面检查，再检查多值查询、中文编码、锚点、替换和路由释放。
- `navigation.mjs` 检查五页互链、九个视口宽度、窄屏菜单与九项跑分，记录失败的网络请求。
- `mesh.mjs` 用 Chrome 输入法合成事件、按键和表单操作核对真实页面。逐帧检查子任务上下移动、按钮样式和滚动位置，主动破坏五处 DOM，检查告警，再重复挂载并清理。
- `cold.mjs` 在严格内容安全策略下独立记录 10,000 行模板的克隆、订阅、文本写入、集合分配与属性描述符读取。探针不会加载到计时页面。
- `arrays.mjs` 需要能用 Git 读取上版 `1b4cfc5`。七个方法分别在新的计算属性里遍历一万个数字，另一容器只把末项改成负数，页面结果必须从 0 变为 1。这样 `find`、`every` 和 `some` 也要读到末尾。每轮轮换方法顺序和内核先后，28 轮记录从写入到 DOM 更新的主线程用时。此项隔离数组本身的开销，不含对象字段跟踪或帧呈现。用 `node tests/chromium/arrays.mjs --check` 复核公开逐轮数据。加上原始输出目录，还会逐份比对 56 个开发者工具文件。
- `selects.mjs` 先准备 500 个原生下拉框和 4,000 个选项，再单独计时绑定、更新和分批释放。默认 16 轮，可用 `SELECT_ROUNDS` 设置轮数。
- `duel.mjs` 对照逐轮读数检查页面的中位数、P95、内存、体积、分布图、CPU 火焰图缩放和关闭后的订阅释放。
- `play.mjs` 运行四份模板，测试输入合并、缩进、复制、重置与错误恢复。复制测试用内存接收文本，保留系统剪贴板。
- `examples.mjs` 在浏览器直接加载 README、llms.txt、接入指南和绑定指南的第一个示例模块，验证勾选、改名、撤销、SVG 滑块和动态选项。
- `storage.mjs` 直接在两个标签页中测试 localStorage 和 IndexedDB，包含首次保存、嵌套编辑、重载、损坏存档、失败重试和卸载前最后一次写入。每种存储还会做 5 轮并发保存，另用第三个标签页核对已提交文档。
- `practical.mjs` 使用实战页的真实按钮验证请求中编辑、断网、乱序到达、独立历史、SVG、错误恢复、焦点、两页同步和前进后退。

在另一个终端运行测量。设置 `OUT_DIR` 会写入逐次 JSON 读数和 Chrome Performance 可以载入的 `.json.gz` 轨迹。留空只输出结果。每轮用新的目录保留旧记录。

```powershell
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$driver = 'D:\tools\node_modules\playwright-core\index.mjs'
$env:OUT_DIR = Join-Path $env:TEMP ('pulse-' + [guid]::NewGuid().ToString('N'))
node tests/chromium/profile.mjs $chrome $driver
node tests/chromium/memory.mjs $chrome $driver
```

- `profile.mjs` 先记录初始挂载行数、参与布局的行数和订阅数，再在帧回调内切换排序字段、点击排序方向，每轮轮换字段顺序。两个工作台模式各测 150 次，另调用跑分页真实的全量倒序 25 次。没有把准备、校验或后续卸载算到更新里。测量从发起操作算起，不包含物理输入前的等待。
- `timing.mjs` 按进程和线程找出第一次更新后的 Paint，合并同类嵌套区间，再按 AnimationFrame 的 ID 核对 Presentation 事件。若没有匹配则报错，不能把回调时间当成呈现。P95 取升序第 `ceil(n × 0.95)` 个样本。
- `memory.mjs` 在同一个页面交替挂载两种工作台各 12 次，共 24 轮，在状态编辑、撤销、排序、长距离滚动和筛选后卸载。采样前用 CDP 请求两次垃圾回收。核对状态、历史、事件监听和订阅数，并用 WeakRef 检查旧行、按钮和滚动区。此处的 JS 堆含整个隔离页面，浏览器进程开销不在其中。

## 可选的 SolidJS 对照

`compare.mjs` 接收一个独立测试目录的 `node_modules` 路径。目录应包含 `solid-v1`（`solid-js@1.9.21` 的目录别名）、`solid-js@2.0.5`、`@solidjs/web@2.0.5` 和 `@solidjs/signals@2.0.5`。只有隔离页通过本地导入映射读取这些发行版的生产模块。对照库独立于站点，无需 JSX 或打包过程。

```powershell
node tests/chromium/compare.mjs $chrome $driver 'D:\controls\node_modules'
```

三套实现共用 1,000 条不可变数据、四列行结构、同一份 CSS、相同的视口控制器和测试顺序。按工单、按位置两组完整挂载，按需组只挂首窗 25 行。每种组合预热一次，再跑 12 轮。引擎、模式和操作的先后顺序每轮轮换。更新计时包括创建排列、框架响应和视口投影，止于微任务结束。每次操作后按行核对字段、节点身份或槽位，再恢复初始顺序。节点搬动另用 MutationObserver 计数。输入框选区在不隐藏行的独立表体上测试。

选中切换单独测量。三套实现复用同一批已挂载的节点。每组连续切换 20 次，每次都刷新微任务，每组校验总共只写 40 行。轮换先后顺序三遍，各跳过首组，保留 30 组平均值。`selection.js` 对 Solid 2 使用只改前后两个键的增量派生，避免整张选择表替换的额外工作。

这些是指定工单和合成列表上的局部对照，不能代表所有应用或官方排行榜。请在同样的设备、电源模式和负载下比较。详见[测量结果](../../bench/RESULTS.md)。

## 单文件实战版复核

[本版记录](../../docs/verification.md)使用三个独立会话的原始样本。解压实战版压缩包后，从 `PulseBoard` 子目录运行以下命令。复核只读本地数据，不需要启动服务或浏览器。

```powershell
node tests/chromium/replay.mjs ../results
```

下节的旧版快照和新旧对照命令适用于此前的列表重排专项证据包。实战版压缩包仅包含当前源码和本版结果。

## 新旧版本与离线复核

证据包里的 `original/` 是修改前的项目快照。保持新版服务运行，在另一个终端进入旧版快照目录启动第二个静态服务。

```powershell
python -m http.server 4174 --bind 127.0.0.1
```

将 `OUT_DIR` 设到新的输出目录，再启动成对测量。每种页面各跑 5 组，每组交替先测旧版或新版，预热 1 次，再倒序 5 次。每次倒序都核对 1,000 个节点和顺序。此组的新旧跑分页都在同一个列表上连续倒序，和正式测试每次重建列表的条件不同。

```powershell
$env:OUT_DIR = Join-Path $env:TEMP ('pulse-ab-' + [guid]::NewGuid().ToString('N'))
node tests/chromium/ab.mjs $chrome $driver http://127.0.0.1:4174/
```

以下两个命令仅需 Node。将 `$results` 指向解压后的 `results` 目录。`replay.mjs` 从每个子目录的压缩轨迹重新提取帧编号和阶段耗时，逐次比对 JSON 及其汇总。`summary.mjs` 读取各轮 JSON，合并原始样本并重算分位数，把报告数据输出到终端。报告页的 `data.json` 保存了同样的数据，缩进有区别。

```powershell
$results = 'D:\PulseBoard-Chromium\results'
node tests/chromium/replay.mjs $results
node tests/chromium/summary.mjs 2026-12-14 $results
```

本次证据目录中 `chrome159-*` 与 `chromium156-*` 为各 3 次正式管线测试，`ab159-*` 与 `ab156-*` 为各 2 次新旧对照。`control-*` 为 3 次框架对照，`memory` 保存内存和弱引用检查。原始 `.json.gz` 可直接导入 Chrome DevTools 的 Performance 面板。切换报告页面上的浏览器选项只改变管线数据与版本对照，框架及内存测量固定使用 Chrome 159。
