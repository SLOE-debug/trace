import { isolate, selector, store } from '../trace.js'
import { code, priorities, seedTickets, statuses } from './tickets.js'

export function createBoard() {
  return store({
    items: seedTickets(),
    get all() { return Object.values(this.items) },
    get total() { return this.all.length },
    get summary() {
      const counts = Object.fromEntries(statuses.map(status => [status, 0]))
      let urgent = 0, hours = 0
      for (const item of this.all) {
        counts[item.status]++
        if (item.priority === '紧急' && item.status !== '已完成') urgent++
        hours += item.hours
      }
      return { counts, urgent, hours, working: counts['进行中'] }
    },
    get counts() { return this.summary.counts },
    get working() { return this.summary.working },
    get urgent() { return this.summary.urgent },
    get hours() { return this.summary.hours }
  }, 'board')
}

export function shareSummary(board) {
  // One selector watches the native getter's inputs. Readers subscribe to the
  // current snapshot identity and always read the getter, even before a flush.
  const read = () => board.summary
  const current = selector(read)
  return () => {
    const snapshot = isolate(read)
    current(snapshot)
    return snapshot
  }
}

function matches(item, term) {
  return [code(item.id), item.title, item.owner, ...item.tags]
    .join(' ').toLowerCase().includes(term)
}

export function createViewState(board, current) {
  return store({
    current, marked: { ids: {} }, status: '', urgent: false, query: '', term: '',
    sort: 'id', ascending: false, confirming: false,
    get matches() {
      const { status, urgent, term } = this
      if (!status && !urgent && !term) return board.all
      return board.all.filter(item =>
        (!status || item.status === status) &&
        (!urgent || item.priority === '紧急') &&
        (!term || matches(item, term)))
    },
    // Both directions share the expensive grouping pass. Never reverse board.all in place.
    get orders() {
      const { sort, matches } = this
      const newest = matches.toReversed()
      if (sort === 'id') return [matches, newest]
      // Numeric object keys arrive in ascending order. Keep newer tickets first within a tie.
      const rank = sort === 'priority' ? item => priorities.indexOf(item.priority) : item => item.hours
      const groups = Map.groupBy(newest, rank)
      const keys = [...groups.keys()].sort((a, b) => a - b)
      const collect = key => groups.get(key)
      return [keys.flatMap(collect), keys.reverse().flatMap(collect)]
    },
    get visible() { return this.orders[this.ascending ? 0 : 1] },
    get filtered() { return !!(this.status || this.urgent || this.query) },
    get selection() { return Object.keys(this.marked.ids).map(id => board.items[id]).filter(Boolean) },
    get visibleChecked() {
      return this.selection.length ? this.visible.filter(item => this.marked.ids[item.id]).length : 0
    },
    get allChecked() { return this.visible.length > 0 && this.visibleChecked === this.visible.length },
    get someChecked() { return this.visibleChecked > 0 && !this.allChecked }
  }, 'view')
}
