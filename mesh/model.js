import { createTrace } from '../trace.js'

export const labels = ['设计', '开发', '联调', '验收']
export const priorities = ['低', '中', '高']
export const id = item => item.id

function dataset() {
  const people = ['林遥', '陈默', '周晴', '方宁'].map((name, i) => ({ id: i + 1, name }))
  const rows = [
    ['优化工单搜索', 0, 8, 35, 2, '设计 开发 联调', '验证中文关键词和编号检索', '梳理筛选条件', '补全联想词', '检查空结果'],
    ['整理导入模板', 2, 4, 10, 1, '设计 验收', '统一列名和日期格式', '核对必填项', '更新示例数据'],
    ['接入消息提醒', 1, 6, 65, 2, '开发 联调', '记录投递失败的原因', '接入通知服务', '验证重试机制', '检查免打扰'],
    ['调整成员权限', 0, 3, 50, 1, '开发', '按角色开放编辑权限', '对齐角色名单', '核对权限边界'],
    ['完成月报导出', 3, 5, 100, 0, '联调 验收', '已核对报表汇总值', '导出工时明细', '确认下载链接'],
    ['统一状态样式', 1, 2, 100, 0, '设计 验收', '确认三种状态颜色', '替换旧图标', '检查对比度']
  ]
  const cards = rows.map(([title, member, hours, progress, p, tags, note, ...tasks], i) => ({
    id: 101 + i, title, owner: people[member], hours, progress, note, review: !i,
    priority: priorities[p], tags: tags.split(' '),
    subtasks: tasks.map((title, j) => ({
      id: 10 * (101 + i) + j, title, done: progress >= 100 || progress > 30 && !j,
      owner: people[(member + j) % people.length]
    }))
  }))
  const columns = ['待处理', '进行中', '已完成'].map((name, i) => ({
    id: i + 1, name, cards: cards.slice(2 * i, 2 * i + 2)
  }))
  return { cards, people, columns }
}

export function createMesh() {
  const trace = createTrace('联动沙盘')
  const { cards, people, columns } = dataset()
  const board = {
    columns, pinned: [cards[0], cards[2]],
    team: { members: people, get roster() { return this.members.filter(Boolean) } },
    get cards() { return this.columns.flatMap(column => column.cards) },
    get tasks() { return this.cards.flatMap(card => card.subtasks) },
    get done() { return this.tasks.filter(task => task.done).length },
    get rate() { return this.tasks.length ? Math.round(this.done * 100 / this.tasks.length) : 0 },
    get workload() {
      const counts = new Map(this.team.roster.map(m => [m.id, 0]))
      for (const card of this.cards) counts.set(card.owner.id, counts.get(card.owner.id) + (card.hours ?? 0))
      return counts
    },
    get hours() { return [...this.workload.values()].reduce((sum, n) => sum + n, 0) },
    get counts() { return labels.map(tag => this.cards.filter(c => c.tags.includes(tag)).length) }
  }
  const sprint = { focus: cards[0], queue: cards.slice(), members: people }
  const editor = { current: cards[0], members: people }
  const boardStore = trace.store(board, 'board')
  const sprintStore = trace.store(sprint, 'sprint')
  const editorStore = trace.store(editor, 'editor')
  // Only the verifier and identity-based deletion read the originals. All writes go through stores.
  return { trace, boardStore, sprintStore, editorStore, teamStore: boardStore.team,
    raw: { board, sprint, editor } }
}
