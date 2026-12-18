import { start } from '../app/workbench.js'
import { inspect } from '../trace-inspector.js'
import { getStores, history, subscriptions } from '../trace.js'

function check(value, message) {
  if (!value) throw Error(message)
}

const tick = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

export async function checkBoard(report) {
  const host = document.createElement('div'), drawer = document.createElement('footer')
  document.body.append(host, drawer)
  const initial = subscriptions(), initialUndo = history.undoCount
  const teardown = start(host, ms => inspect(drawer, ms))
  const q = selector => host.querySelector(selector)
  const info = selector => drawer.querySelector(selector)
  const text = selector => q(selector).textContent.trim()
  const field = name => q(`[name="${name}"]`)
  const row = id => document.getElementById('ticket-' + id)
  const rows = q('tbody').rows
  const click = async element => {
    element.click()
    await tick()
  }
  const set = async (element, value) => {
    element.value = value
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    await tick()
  }
  const shortcut = async key => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, cancelable: true }))
    await tick()
  }
  const first = row(1000), second = row(999)
  const state = () => getStores().board.items
  const metric = id => Number(text('#' + id).replaceAll(',', '').replace('小时', ''))
  const verifyMetrics = () => {
    const items = Object.values(state())
    check(items.length === metric('total'), '总数错误')
    const labels = ['', '待处理', '进行中', '已完成']
    const counters = host.querySelectorAll('button.filter > span')
    check(counters.length === labels.length, '筛选项数量错误')
    for (const [i, label] of labels.entries()) {
      const expected = label ? items.filter(x => x.status === label).length : items.length
      check(Number(counters[i].textContent.replaceAll(',', '')) === expected, '筛选计数错误 ' + label)
    }
    check(items.filter(x => x.status === '进行中').length === metric('working'), '进行中数量错误')
    check(items.filter(x => x.priority === '紧急' && x.status !== '已完成').length === metric('urgent'), '紧急待办数量错误')
    check(items.reduce((n, x) => n + x.hours, 0) === metric('hours'), '工时合计错误')
  }

  try {
    if (!field('title')) await click(first.querySelector('.ticket-title'))
    const baseline = subscriptions()
    check(rows.length === 1000 && rows[0] === first, '必须有 1000 行真实数据')
    check(new Set(Object.values(state()).map(x => x.title)).size === 1000, '工单标题重复')
    check(field('status').value === '进行中' && field('priority').value === '高', '详情初始值')
    check(q('#search').placeholder === '搜索编号、标题或成员', '搜索提示不正确')
    check(q('.sidebar-main #sort') && !q('.sidebar-main #fail'), '筛选区与辅助按钮应独立')
    check(field('tags').placeholder === '多个标签用逗号分隔' &&
      !text('.editor-fields').includes('多个标签用逗号分隔'), '标签提示重复')
    check(host.querySelectorAll('.select.with-icon > select').length === 4, '下拉框结构')
    check(info('#active').textContent.replaceAll(',', '') === String(baseline), '实际活跃订阅')
    verifyMetrics()
    report('1000 个不同标题，1000 个真实行节点，四个全局指标和筛选计数与逐条统计一致')

    await click(first.querySelector('.state'))
    check(field('status').value === '已完成' && !q('[type=submit]:enabled'), '详情跟随行内状态')
    check(first.dataset.flash && !second.dataset.flash, '仅目标行闪动')
    await click(second.querySelector('.priority'))
    check(state()[999].priority === '低', '优先级循环')
    verifyMetrics()
    await shortcut('z')
    check(state()[999].priority === '紧急' && !q('#redo').disabled, 'Ctrl+Z')
    await shortcut('y')
    check(state()[999].priority === '低' && q('#redo').disabled, 'Ctrl+Y')
    await click(q('#undo'))
    await click(q('#undo'))
    check(subscriptions() === baseline, '两次撤销后订阅差异')
    report('行内切换、单行反馈、撤销与重做快捷键')

    await click(q('#direction'))
    check(rows[999] === first && rows[0] === row(1), '编号升序和节点复用')
    await set(q('#sort'), 'hours')
    check(Number(rows[0].querySelector('.estimate').firstChild.data) === 16, '工时排序')
    await set(q('#sort'), 'priority')
    check(rows[0].querySelector('.priority').dataset.level === '紧急', '优先级排序')
    await set(q('#sort'), 'id')
    check(rows[0] === first, '恢复编号倒序')
    await click(q('.filters button.filter:nth-of-type(3)'))
    check(rows.length === metric('working') && row(1000) === first, '状态筛选')
    await click(q('#urgent-only'))
    check([...rows].every(tr => tr.querySelector('.priority').dataset.level === '紧急'), '仅看紧急')
    await click(q('.filters .text-button'))
    await set(q('#search'), '不存在的词')
    await set(q('#search'), 'pb-1000')
    await new Promise(resolve => setTimeout(resolve, 160))
    check(rows.length === 1 && rows[0] === row(1000), '防抖搜索')
    await click(q('.search button'))
    check(rows.length === 1000 && subscriptions() === baseline, '筛选还原后订阅数')
    report('三种排序、状态和紧急筛选、防抖搜索、清空后恢复全部订阅')

    const n = history.undoCount
    await set(field('title'), '<b>标题只是文本</b>')
    await set(field('hours'), '9.5')
    await set(field('owner'), '苏婧')
    await set(field('tags'), '验收, 支付，验收')
    check(history.undoCount === n && history.canRedo, '草稿污染历史')
    check(text('.save-state') === '有未保存的改动' && state()[1000].hours === 6, '局部草稿泄露')
    await click(row(1000).querySelector('.state'))
    check(field('title').value.includes('标题只是文本') && field('status').value === '已完成', '行内更新覆盖草稿')
    await click(q('button[type=submit]'))
    check(text('.save-state') === '已保存' && state()[1000].hours === 9.5, '草稿提交')
    const saved = history.entries.at(-1)
    check(saved.label === '更新工单' && saved.patches.length === 4, '保存必须是一个事务')
    check(!row(1000).querySelector('b') && state()[1000].tags.join('/') === '验收/支付', '文本安全和标签去重')
    verifyMetrics()
    await click(q('#undo'))
    check(field('owner').value === '林知远' && field('hours').value === '6', '撤销后详情同步')
    await click(q('#redo'))
    check(field('owner').value === '苏婧' && field('status').value === '已完成', '重做后详情同步')
    report('草稿隔离、表单提交、撤销重做、文本安全及多字段原子保存')

    await click(q('#new'))
    check(!field('title').value && q('button[type=submit]').disabled, '新建空表单')
    await set(field('title'), '测试新建工单')
    await set(field('hours'), '0')
    check(q('button[type=submit]').disabled, '无效工时校验')
    await set(field('hours'), '3')
    await set(field('priority'), '紧急')
    await click(q('button[type=submit]'))
    check(rows.length === 1001 && rows[0] === row(1001), '创建并选中新工单')
    verifyMetrics()
    await click(q('#undo'))
    check(rows.length === 1000 && q('.details .empty'), '撤销创建')
    await click(q('#redo'))
    check(rows.length === 1001 && row(1001), '重做创建')
    await click(row(1001).querySelector('.ticket-title'))
    check(field('title').value === '测试新建工单', '打开详情')
    await click(row(1001).querySelector('input'))
    await click(row(999).querySelector('input'))
    check(q('#select-all').indeterminate && q('.bulk'), '部分选择')
    await click(q('.bulk .button'))
    check(state()[1001].status === '已完成' && state()[999].status === '已完成', '批量完成')
    await click(q('#undo'))
    check(state()[1001].status === '待处理' && state()[999].status === '待处理', '批量撤销')
    await click(row(1001).querySelector('input'))
    await click(row(999).querySelector('input'))
    await click(q('.bulk .danger'))
    check(rows.length === 999 && !row(999) && !q('.bulk') && q('.details .empty'), '批量删除')
    await shortcut('z')
    verifyMetrics()
    check(rows.length === 1001 && row(999).dataset.flash, '恢复删除并闪动')
    report('新建与校验、批量完成、批量删除、撤销后恢复')

    const previous = history.undoCount, value = JSON.stringify(state())
    await click(q('#fail'))
    check(info('#trace-body').hidden && text('#pulse-notice').includes('已回滚'), '抽屉折叠时缺少回滚提示')
    check(history.undoCount === previous && JSON.stringify(state()) === value && history.canRedo, '回滚未恢复完整状态')
    await click(info('.trace-toggle'))
    check(!info('.trace-lines').textContent.includes('#undefined'), '错误的草稿编号')
    check(info('.trace-lines [data-type="rollback"] code')?.textContent.endsWith('.status'), '回滚记录')
    check(info('.trace-lines [data-type="undo"]') && info('.trace-lines [data-type="redo"]'), '缺少历史记录')
    check(+info('#elapsed').textContent >= 0, '刷新耗时')
    await click(info('.text-button'))
    check(!info('.trace-lines').childElementCount, '清空追踪记录')
    report('模拟失败后逐项比对，历史不变，抽屉实时显示撤销、重做与回滚')
  } finally {
    teardown()
    host.remove()
    drawer.remove()
  }
  check(subscriptions() === initial, '卸载后存在未释放订阅')
  check(!getStores().board && !getStores().draft && !getStores().view, '卸载后存在遗留状态')
  check(history.undoCount === initialUndo, '卸载后存在孤立历史')
  await shortcut('z')
  check(history.undoCount === initialUndo, '快捷键未注销')
  report('根卸载清理全部工作台状态、订阅、历史和快捷键')
}
