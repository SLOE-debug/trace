// Run the same operations on a native oracle and on each side of a shared store.
export const cards = () => Array.from({ length: 9 }, (_, i) => ({ id: i + 1, title: '工单' + (i + 1) }))
export function seed(items) { return [items[2], items[0], items[4], items[1], items[3]] }
export const operations = [
  ['splice', (a, p) => a.splice(1, 2, p[5], p[6], p[7])],
  ['splice(-2)', a => a.splice(-2)],
  ['push', (a, p) => a.push(p[5], p[6])],
  ['pop', a => a.pop()],
  ['shift', a => a.shift()],
  ['unshift', (a, p) => a.unshift(p[6], p[5])],
  ['sort', a => a.sort((x, y) => x.id - y.id)],
  ['reverse', a => a.reverse()],
  ['fill', (a, p) => a.fill(p[5], 1, -1)],
  ['copyWithin', a => a.copyWithin(1, 2)],
  ['copyWithin 重叠', a => a.copyWithin(2, 0, 3)],
  ['length 截断', a => { a.length = 2 }],
  ['length 清零', a => { a.length = 0 }],
  ['length 扩展', a => { a.length = 9 }],
  ['稀疏写入', (a, p) => { a[12] = p[5] }],
  ['中间删除', a => { delete a[1] }],
  ['显式 undefined', a => { a[1] = undefined }],
  ['稀疏拷贝', a => { delete a[1]; a.copyWithin(2, 0) }],
  ['同一对象多份引用', (a, p) => { a.fill(p[0], 1, 4); a[2].title += ' · 已读' }],
  ['连续搬移', (a, p) => {
    a.unshift(p[7])
    a.splice(2, 1, p[8])
    a.reverse()
    a.sort((x, y) => y.id - x.id)
    a.pop()
    const at = a.indexOf(p[2])
    if (at < 0) throw Error('未找到原始对象，禁止误删最后一项')
    a.splice(at, 1)
  }]
]

export function slot(item) {
  return item === undefined ? '空值' : item === null ? '无' : item.id + '/' + item.title
}
export function shape(a) {
  return a.length + ':' + Array.from({ length: a.length }, (_, i) =>
    i in a ? slot(a[i]) : '空位').join('|')
}
export function observeList(items, target) {
  return { items, get digest() { return shape(this.items) },
    get total() { return this.items.reduce((n, item) => n + (item?.id || 0), 0) },
    get found() { return [this.items.includes(target), this.items.indexOf(target), this.items.lastIndexOf(target)] }
  }
}
