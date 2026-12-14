import { subscriptions } from '../trace.js'
import { create } from './workload.js'

const frame = () => new Promise(requestAnimationFrame)
const heap = () => performance.memory?.usedJSHeapSize

// Only the two reorder cases observe child-list mutations. No subtree observers.
function countMoves(host) {
  let n = 0
  function add(records) {
    for (const record of records) n += record.addedNodes.length
  }
  const observer = new MutationObserver(add)
  observer.observe(host, { childList: true })
  return () => {
    add(observer.takeRecords())
    observer.disconnect()
    return n
  }
}

function verify(host, task, old, moves) {
  if (moves !== task.moves) throw Error('移动次数偏离预期，实际 ' + moves)
  const expected = task.size ?? 1000
  let n = 0
  for (let row = host.firstElementChild; row; row = row.nextElementSibling) {
    const index = task.index ? task.index(n) : n
    if (+row.dataset.id !== index + 1 || old && old[index] !== row || task.verify && !task.verify(row, n))
      throw Error('第 ' + (n + 1) + ' 行的顺序、身份或数据不符合预期')
    n++
  }
  if (n !== expected) throw Error('实际行数为 ' + n)
}

function verifyWindow(host, state, size) {
  const { order } = state
  if (order.length !== size || order.some((id, i) => id !== size - i))
    throw Error('完整数据未正确倒序')
  if (!host.childElementCount || host.childElementCount >= size)
    throw Error('视口未按需挂载')
  for (const row of host.children) {
    const i = +row.getAttribute('aria-rowindex') - 2
    if (+row.dataset.id !== order[i]) throw Error('视口行和逻辑位置不一致')
  }
}

// Prepare and validate outside the measured interval. Each task owns a fresh root.
export async function measure(host, task, report) {
  const baseline = subscriptions()
  let fixture, finish
  try {
    if (task.run) fixture = create(host, task.virtual ? task.size : 1000, task.virtual)
    report?.(subscriptions())
    await frame()
    await frame()
    const old = []
    if (task.run && !task.virtual && task.size !== 0)
      for (let n = host.firstElementChild; n; n = n.nextElementSibling) old.push(n)
    if (task.index) finish = countMoves(host)
    const before = subscriptions(), heapBefore = heap()
    const start = performance.mark('trace-bench:start').startTime
    if (task.run) task.run(fixture.state)
    else fixture = create(host, task.size)
    await Promise.resolve()
    // Include the keyed update and the subsequent viewport projection.
    await Promise.resolve()
    const ms = performance.now() - start
    performance.mark('trace-bench:dom')
    const after = subscriptions(), heapAfter = heap()
    const moves = finish?.()
    finish = null
    await frame()
    const nextFrame = performance.now() - start
    performance.mark('trace-bench:raf')
    report?.(after)
    await frame()
    if (task.virtual) verifyWindow(host, fixture.state, task.size)
    else verify(host, task, old.length && old, moves)
    return { ms, nextFrame, before, after, heapBefore, heapAfter, moves, mounted: host.childElementCount }
  } finally {
    for (const name of ['start', 'dom', 'raf']) performance.clearMarks('trace-bench:' + name)
    finish?.()
    fixture?.unmount()
    report?.(subscriptions())
    if (subscriptions() !== baseline) throw Error('卸载后订阅未回到起始值')
  }
}
