import { html } from '../../trace.js'
import { list, names } from './model.js'

const groups = { list: '千行列表', fanout: '共享成员', deep: '嵌套数组', form: '表单镜像' }

export function stress(rows) {
  const detached = rows.flatMap(r => r.detached)
  const templates = detached.filter(node => node.type === 'TEMPLATE').length
  const sum = k => rows.reduce((total, v) => total + v[k], 0).toLocaleString('zh-CN')
  return html`<details class="stress">
    <summary>同一页面连续挂载与卸载 · 共 ${sum('n')} 次</summary>
    <p>每个场景保留同一份页面，重复挂载、操作和卸载 24 轮。每轮对变更前后出现的元素去重并建立弱引用，卸载和两次回收后逐一查验。共检查 ${sum('watched')} 个元素，仍存活 ${sum('held')} 个。</p>
    <div class="scroll">
      <table aria-label="重复挂载与回收">
        <thead><tr><th>场景</th><th>方案</th><th>受检元素</th><th>仍存活</th><th>首轮节点增量</th><th>末轮节点增量</th><th>节点增量范围</th><th>最大监听增量</th></tr></thead>
        <tbody>${list(rows, row => html`<tr>
          <th scope="row">${groups[row.group]}</th><td>${names[row.engine]}</td>
          <td>${row.watched.toLocaleString('zh-CN')}</td><td>${row.held}</td>
          <td>${row.first}</td><td>${row.last}</td><td>${row.min} ～ ${row.max}</td><td>${row.listeners}</td>
        </tr>`)}</tbody>
      </table>
    </div>
    <p>节点和监听的增量均以该页首次挂载前为基线。Trace 的模板缓存也计入节点总量。所有方案在各组末轮共记录 ${detached.length} 棵分离树，其中 ${templates} 棵的根为 TEMPLATE。弱引用只覆盖实测应用元素，不能据此推断任意业务代码都没有泄漏。</p>
  </details>`
}
