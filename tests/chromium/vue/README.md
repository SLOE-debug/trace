# 在 Chrome 复测 Trace 和 Vue 3

[浏览器报告](../../../bench/duel/) · [每轮读数](../../../bench/duel/observations.json) · [冷挂载逐轮记录](../../../bench/duel/cold.json) · [汇总与文件指纹](../../../bench/duel/results.json) · [完整脚本](https://github.com/SLOE-debug/trace/tree/main/tests/chromium/vue)

## 只复核仓库里的数据

在仓库根目录用 Node 执行 `node tests/chromium/vue/check.mjs`。它核对工作负载、框架源文件与逐轮数据的 SHA-256，再从 48 轮计时和 24 轮内存数据重新计算全部分位数，检查火焰图每层的采样数，并核对两组冷挂载的 32 轮计时、峰值和源码。展开“四列全动态的逐轮对照”可看每轮 DOM 写入和呈现时间。按同一调度、同一轮号与同一操作配对，先后次序轮换，耗时相等不计为更快。逐对计数和分别比较中位数可能得到不同的排序。下载的 [Markdown 对比表](../../../bench/duel/RESULTS.md) 也由同一份汇总生成，逐字检查。此步骤无需安装软件包或启动浏览器。要重新录制或核对原始 DevTools 文件，按下文操作。

## 环境

2026 年 12 月 18 日使用 Windows 11、Intel Core i5-13600K、Node 24.13.0、独立无头 Google Chrome 159.0.8154.112、Playwright Core 1.64.1，视口 1440 × 900、设备像素比 1、中文环境，未人为调低 CPU 速度。主表对所有方案统一使用 6 个性能核的 12 个逻辑处理器。另有一组由系统默认调度的同期对照。浏览器负载、温度、刷新率和硬件都会改变读数。

测量时从 [npm 正式通道](https://registry.npmjs.org/vue/3.5.48) 核对版本。Vue 3.5.48 使用 `vue.runtime.esm-browser.prod.js` 和同版本离线模板编译器。Pinia 4.1.1 使用真实的 `defineStore` 和 `disposePinia`。Vue Router 5.7.5 只参与体积测量。可对照 [Vue 生产部署说明](https://vuejs.org/guide/best-practices/production-deployment.html)、[Pinia 接入说明](https://pinia.vuejs.org/getting-started.html)、[Vue Router 安装说明](https://router.vuejs.org/installation.html)。

对照库、编译器、浏览器驱动、原始轨迹放在仓库外。下列步骤仅为复现对照实验，打开网站无需这些工具。先从仓库根目录开启静态服务。

```powershell
npm run dev
```

在另一个临时 PowerShell 终端进入同一目录。需要完整的 Git 历史，脚本会读取旧提交里的单个模块。指向实际的 Chrome 可执行文件，每轮使用独立的新结果目录。

本机逻辑处理器 0 至 11 对应性能核，掩码为 `0xFFF`。该值只适用于相同拓扑。复测其他机器时先查明[处理器分组和效率类别](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-system_cpu_set_information)，使用对应掩码。只调整临时终端及其子进程，退出该终端即可结束限制。

```powershell
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$scratch = Join-Path $env:TEMP ('trace-duel-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch -ErrorAction Stop | Out-Null
Set-Content -LiteralPath (Join-Path $scratch 'package.json') -Value '{"private":true}' -Encoding ascii
if ((npm --prefix "$scratch" prefix) -ne $scratch) { throw '临时项目路径不匹配' }
npm --prefix "$scratch" install --save-exact --ignore-scripts --no-audit --no-fund vue@3.5.48 '@vue/compiler-dom@3.5.48' pinia@4.1.1 vue-router@5.7.5 terser@5.51.4 playwright-core@1.64.1
if ($LASTEXITCODE) { throw '安装独立对照包失败' }
$modules = Join-Path $scratch 'node_modules'
$driver = Join-Path $modules 'playwright-core/index.mjs'
$env:TRACE_BASE = 'http://127.0.0.1:4173/'
$measurements = Join-Path $scratch 'measurements'
$env:COLD_ROUNDS = 32
$env:COLD_SCHEDULING = 'default'
$env:OUT_DIR = Join-Path $measurements $env:COLD_SCHEDULING
node tests/chromium/vue/cold.mjs $chrome $driver $modules
if ($LASTEXITCODE) { throw '默认调度冷挂载采集失败' }

(Get-Process -Id $PID).ProcessorAffinity = [IntPtr]0xFFF
$env:COLD_SCHEDULING = 'performance'
$env:OUT_DIR = Join-Path $measurements $env:COLD_SCHEDULING
node tests/chromium/vue/cold.mjs $chrome $driver $modules
if ($LASTEXITCODE) { throw '性能核冷挂载采集失败' }
$env:OUT_DIR = $measurements
node tests/chromium/vue/cold-report.mjs
if ($LASTEXITCODE) { throw '冷挂载轨迹复核失败' }
$env:ROUNDS = 48
$env:MEM_ROUNDS = 24
foreach ($name in 'sizes','run','memory','profile','heap','cycles') {
  node "tests/chromium/vue/$name.mjs" $chrome $driver $modules
  if ($LASTEXITCODE) { throw "采集失败 $name" }
}
node tests/chromium/vue/report.mjs
```

在 macOS 或 Linux 使用相同的环境变量与参数顺序，将路径换成本地位置。脚本仅启动临时无头实例，无需开放远程调试端口。`fixtures.mjs` 在测试页面拦截本地 `__duel/` 路径，从外部目录读取对照文件并编译 Vue 模板。Trace 从实际静态站点读取。测试需使用本地源代码版本与本地站点，勿把脚本的环境变量指向其他站点。

## 单独核对冷挂载

- `cold.mjs` 通过 Git 读取 [1b4cfc5](https://github.com/SLOE-debug/trace/tree/1b4cfc530f5594c84405489b79da988e94110ee3) 的内核，校验 SHA-256。拦截本地测试页面的模块请求，交替提供原版和本次源码。每次都重新加载页面，先解析模块，再计首次渲染。不会改工作区。
- [主表和四列模板](https://github.com/SLOE-debug/trace/blob/main/tests/chromium/vue/trace-view.js) 只使用普通插值。默认场景更新标题和选中态。四列场景的工单号、标题、负责人和工时都能改变，工单号与行键独立。Vue 两个模板的 `v-memo` 包含各自的全部可变字段及选中态。[手写原生行](https://github.com/SLOE-debug/trace/blob/main/tests/chromium/vue/native-view.js) 独立加载，仅在主表另列。
- 两版内核各跑普通插值、四列全动态和单标题属性写入。Vue 跑普通标题和四列全动态。只有明确标注的两项属性对照经 [cold-views.mjs](https://github.com/SLOE-debug/trace/blob/main/tests/chromium/vue/cold-views.mjs) 将单标题替换成 `.textContent`。脚本检查主模板没有手写行、网址分支或属性写入，并记录实际模板哈希。
- 两种处理器调度各跑 32 轮。每轮的八组样本轮换起点，每八轮反向。千行挂载、万行挂载、千行更新各用新页面。每隔十行更新一行，默认组改 100 个标题，四列组改 400 个单元格。计时后逐行校验原节点、四个值和选中态。内存单独复用主表的万行挂载、清空、卸载流程。共 1,536 份有效计时、512 份内存。由 `cold-report.mjs` 从两组原始文件重算、比对并生成 `cold.json`。两个批次分别展示，不汇总。可从[系统默认调度](https://sloe-debug.github.io/trace/bench/duel/?schedule=default#cold)或[限定性能核](https://sloe-debug.github.io/trace/bench/duel/#cold)直达对应表格。
- `node tests/chromium/cold.mjs $chrome $driver` 另用严格内容安全策略加载带混拼属性和三处动态文本的模板。用固定编号隔离列表键的额外订阅。该检查统计克隆、属性扫描、下标描述符、普通文本在挂载和刷新时创建的 Set 数量。它对浏览器接口插桩，不参与计时。
- `node tests/chromium/selects.mjs $chrome $driver` 单独衡量 500 个下拉框和 4,000 个选项。排除控件创建开销，测绑定、变更选项和交错释放，核对已卸载控件不再响应、订阅清零、事件监听回到基线。

## 单独核对数组遍历

数组对照使用同一套 Chrome 和 Playwright Core，直接从两个版本读取 Trace，独立于 15 项主表。复测前设置一个新的输出目录，运行 `node tests/chromium/arrays.mjs $chrome $driver`。用 `node tests/chromium/arrays.mjs --check $env:OUT_DIR` 对照压缩轨迹复算。只核对公开读数时不传目录。重建网页报告时，将该目录的 `arrays.json` 复制到站点副本的 `bench/pulse/`，页面会检查两个内核版本。

## 计时口径

- `workload.js` 提供相同的生成器和操作。`trace-view.js` 使用数字主键、`each`、`selector`、`bind`。Vue 使用数字主键、`v-for`、`v-memo`、`v-model`，由官方编译器生成渲染模块。四种列表写法都有四列真实内容，无虚拟化、分页、视口裁剪或按需挂载。测试不使用工作台的视口插件。
- 默认 Trace 用 `html` 模板。另一列“Trace 原生行”复用[本地跑分页的行函数](../../../bench/row.js)，手动克隆四个单元格，`raw` 只读固定编号、成员和工时，`effect` 订阅标题和选中。两列都执行 `each` 和 `selector`。Vue 的 `v-memo` 也只比较可变标题和选中标记。三方联动场景不使用原生行。
- 每组重新进入一个页面，首次挂载从数据生成算起，模块下载与解析已完成。其他操作各自重新准备干净的页面内容，并等四次帧回调。对大列表，24 轮覆盖 4 种方案的 24 种顺序。对关联场景，6 轮覆盖 3 种方案的 6 种顺序。计时 48 轮，内存 24 轮。两个轮数均须是 24 的倍数。轮换负载组顺序和组内操作，保留全部慢帧。中位数和 P95 均为升序最近秩。
- `driver.js` 从脚本发起操作计时到框架刷新完毕，再等下拉框的选项观察回调。输入测试由脚本派发 24 个输入事件，每次等待 DOM 更新，报告还给出每套方案 1,152 次输入的延迟。事件之间不等待呈现，也不包含人手打字间隔。
- `verify.js` 在计时结束后逐行比对内容、次序、节点身份、镜像及选中状态。500 张卡片各含两项子任务，改名通过独立的第二个状态容器发起。100 组深层数组变异包含删、插、等长替换、头插、倒序、排序和通过原始对象删除。三类表单操作均有 12 组镜像。
- `timing.mjs` 读取 [DevTools Tracing](https://chromedevtools.github.io/devtools-protocol/tot/Tracing/) 事件，在渲染主线程合并同类事件的嵌套区间，按绘制所在 `AnimationFrame` 的编号匹配 `AnimationFrame::Presentation`。帧回调不是呈现时间。遇到缺失、重用或无法匹配的帧会记录原因并整组重录，不能按耗时过滤。实际呈现为 Chrome 提供的时间戳，不包含显示器扫描输出。
- `gc.mjs` 仅在离线复核时统计主线程的 `MinorGC` 与 `MajorGC`。裁剪到每次操作开始至 DOM 写完的时间窗口，按实际覆盖的区间合并重合和嵌套事件。所有轮次都参与分位数计算，回收时间保留在 DOM 总耗时里。
- 计时轮通过 `performance.memory` 和精确堆读数开关测量写入前后整页 JS 堆差，可能跨垃圾回收。它也可能包含同一渲染进程中之前页面尚未回收的内存。这轮不手动触发回收，写入前后之差可能超过独立内存轮的峰值。独立内存轮用 [Runtime.getHeapUsage](https://chromedevtools.github.io/devtools-protocol/tot/Runtime/#method-getHeapUsage)、`Memory.getDOMCounters`、`UpdateCounters` 记录阶段读数与可观察峰值。初始、稳定、操作后和卸载后读数前均强制回收两次。检查移除的首行弱引用和卸载后的容器，Trace 还断言订阅清零。峰值不含 GPU、所有浏览器进程或完整的原生 DOM 存储。
- `cycles.mjs` 单独保留同一个页面做 24 轮挂载和卸载，用弱引用检查每轮操作前后全部应用元素。逐轮核对节点和事件监听，最后再用 [Chrome DevTools Protocol](https://github.com/ChromeDevTools/devtools-protocol/blob/master/json/browser_protocol.json) 的 `DOM.getDetachedDomNodes` 检查分离树。跟踪用的弱引用会占堆，此阶段不参与堆峰值或速度对比。
- `sizes.mjs` 对两组文件均给出原文件和 Terser 模块压缩后的 gzip 级别 9 字节数。各模块分别压缩后相加。Trace 的可读源码是实际托管内容。Vue 用浏览器生产文件，预编译器不进入下载体积。两套能力不完全相同，路由、持久化与表单校验未计入列表速度。

## 打开证据

- 在 Chrome DevTools 的 Performance 面板载入 `0-large-trace-0.json.gz` 等轨迹，按 `mount10k:start`、`mount10k:dom`、`mount10k:raf` 定位。名称由轮次、场景组、方案和重录序号组成。`heap-*.json.gz` 是独立内存时间线。
- `profile.mjs` 用 CDP Profiler 的 100 微秒请求采样间隔独立采集。用 Performance 面板载入 `trace-mount10k.cpuprofile`，配套 `profile-trace-mount10k.json.gz` 中的 `hot:start` 与 `hot:end` 划定采样窗口。`hot.json` 提供高频函数和调用路径，保留浏览器内部样本。采样点数受系统调度影响，不能直接当作毫秒。`stacks.mjs` 从 CPU 文件按操作时间窗重新取样，核对函数与调用栈计数。页面火焰图保留所有命中样本，按包含子调用的样本数画宽度。点击函数放大查看。除主表 55 组以外，`profile-runs.mjs` 还为四列全动态的千行、万行和定点更新分别采集 Trace 与 Vue 3，共 6 组。例如 `trace-four10k.cpuprofile` 对应四列万行，`vue-update4.cpuprofile` 对应 Vue 更新 400 格。
- 用 Memory 面板载入 `trace-large.heapsnapshot` 与 `trace-idle.heapsnapshot`，比较万行挂载与卸载。原生行、Vue 和 Vue + Pinia 也各有一对。快照单独生成，不影响计时轮。
- 在保留原始目录和同版本源码的情况下，可依次重复执行 `node tests/chromium/vue/cold-report.mjs` 和 `node tests/chromium/vue/report.mjs`。脚本重新解析所有有效轨迹，核对帧、测量次数、版本、顺序、峰值、旧行释放、CPU 采样、堆快照结构以及源文件 SHA-256。报告的网页数据和 `RESULTS.md` 默认写到 `OUT_DIR`。首列 Trace 采用默认模板。对比表中的同轮胜次按同一轮的默认模板与 Vue 3 计时逐对比较，耗时相同不计胜次。要用自己的数据预览对照页，可设置 `REPORT_DIR` 指向另一个站点副本的 `bench/duel` 目录。
- 公共页面提供逐轮读数与轨迹指纹。`observations.json` 的 `hashes` 对应同名 `.json.gz` 文件，`evidence` 对应 CPU 记录及堆快照。原始录制含运行环境信息，默认留在采集机。历史 SolidJS 使用独立的 [列表实验](../README.md) 和 [验收记录](../../../docs/verification.md)，请勿将当时的选中判断直接与完整万行渲染横比。
