import { each, html } from '../../trace.js'

export const engines = ['trace', 'native', 'vue', 'pinia']
export const names = { trace: 'Trace', native: 'Trace 原生行', vue: 'Vue 3', pinia: 'Vue + Pinia' }
export const metrics = { dom: 'DOM 写入', present: '实际呈现', delta: '堆变化' }
export const phases = {
  dom: 'DOM 写入', gc: '其中垃圾回收', style: '样式更新', layout: '布局', prepaint: '绘制前处理',
  paint: '绘制', paintEnd: '到绘制结束', present: '到实际呈现'
}
export const scenarios = {
  mount1k: '首次挂载 1,000 行', mount10k: '首次挂载 10,000 行', select: '万行切换选中',
  update: '每隔 10 行更新', swap: '交换第 2 与 999 行', pairs: '相邻两两交换', reverse: '1,000 行倒序',
  sort: '按工时排序', clear: '清空 1,000 行', unmount: '卸载 1,000 行',
  fanout: '共享成员改名', deep: '嵌套数组连击', input: '连续输入 24 次', checkbox: '多选框勾选', options: '动态下拉选项'
}
export const descriptions = {
  mount1k: '从生成数据到首次挂载，包含建立响应式状态和创建四列内容。',
  mount10k: '创建一万行、四万个单元格。全部行进入页面，不使用虚拟滚动。',
  select: '从第 1 行选中切到第 2 行。核对全部一万行的选中态和节点身份。',
  update: '从第 1 行开始，每 10 行改一次标题，共 100 处。核对未改动的行。',
  swap: '原位互换两个远距离元素，四列数据和选中态随同一行移动。',
  pairs: '500 对相邻行互换，并逐个确认原节点仍存在。',
  reverse: '生成反向顺序，核对全部 1,000 行仍是原来的节点。',
  sort: '按预计工时升序稳定排序，工时相同的行保持原顺序。',
  clear: '把数组设为空，框架应用保留在原容器中。',
  unmount: '直接卸载整个应用，包含订阅释放和 DOM 移除。',
  fanout: '另一个状态容器修改共享成员姓名，核对 500 张卡片和 1,000 条子任务。',
  deep: '100 组各 8 项，依次删除、插入、替换、头插、反转、排序，再用原对象查找并删除临时项。',
  input: '12 个输入框共享一个标题。每次输入后都等待更新完成，24 次连发后再呈现。',
  checkbox: '勾选第二项，核对 12 组复选框和模型中的多选数组。',
  options: '切换成员、新增选项、反转顺序，核对 12 个下拉框的选中值和每个选项。'
}
export const bytes = n => n.toLocaleString('zh-CN') + ' B'
export const kb = n => (n / 1024).toFixed(2) + ' KiB'
export const heap = n => (n / 1e6).toFixed(2)
export const format = (metric, value) => metric === 'delta' ? (value / 1024).toFixed(2) : value.toFixed(3)
export const unit = key => key === 'delta' ? 'KiB' : 'ms'
export const read = (rows, key, field) => rows.find(r => r.engine === key)[field]
export const list = (items, render) => each(() => items, x => x, render)

export function options(state, field, items, title) {
  const keys = Object.keys(items)
  if (keys.includes('')) keys.sort()
  return html`<div class="switch" role="group" aria-label=${title}>
    ${list(keys, key => html`<button aria-pressed=${() => state[field] === key}
      @click=${() => { state[field] = key }}>${items[key]}</button>`)}
  </div>`
}

export function legend(ids) {
  return html`<tr><th>阶段</th>${list(ids, k => html`<th>${names[k]}</th>`)}</tr>`
}
