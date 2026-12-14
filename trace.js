let scope, time = 1, active = 0, pending
const jobs = new Set(), events = [], listeners = new Set()
export function own(fn) {
  if (!scope) return fn
  const group = scope.kids ??= new Set()
  function stop() { if (group.delete(stop)) fn() }
  group.add(stop)
  return stop
}
function attempt(fn, a, b) {
  try { fn(a, b) } catch (e) { (a?.fail || reportError)(e) }
}
function clear(s) { s.kids?.forEach(fn => attempt(fn)); s.kids = null }
export function isolate(fn, s) {
  const prev = scope
  scope = s
  if (s && !s.deps) s.fail = prev?.fail
  try { return fn() } finally { scope = prev }
}

// An edge is [source, last read version, ...keys]. Stable reads reuse the same array.
export function track(s, k) {
  if (!scope?.v) return
  const users = s.subs ??= new Map()
  let edge = users.get(scope)
  if (!edge) {
    users.set(scope, edge = [s])
    scope.deps.push(edge)
    active++
  }
  if (edge[1] !== scope.v) { edge[1] = scope.v; edge.length = 2 }
  if (edge[edge.length - 1] !== k) edge.push(k)
}
export function notify(s, k) {
  if (!s?.subs) return
  if (k == null) { s.rev = null; s.v = ++time }
  else (s.rev ??= Object.create(null))[k] = ++time
  for (const [job, edge] of s.subs) if (job !== scope && edge.includes(k, 2)) {
    if (job.fn) jobs.add(job)
    else if (!job.dirty) { job.dirty = 1; notify(job) }
  }
  if (jobs.size) emit()
}
// 0 prunes stale edges. -1 and +1 suspend and wake a cached getter's dependencies.
function wire(job, mode) {
  let n = 0
  for (const edge of job.deps) {
    if (!mode && edge[1] === job.v) job.deps[n++] = edge
    else {
      const s = edge[0], users = s.subs
      if (mode > 0) users.set(job, edge)
      else {
        users.delete(job)
        if (!users.size && s.ids?.delete(s.id) && !s.ids.size) s.ids.stop()
      }
      active += mode || -1
      if (s.deps && users.size === +(mode > 0)) wire(s, mode || -1)
    }
  }
  if (!mode) job.deps.length = n
}
function execute(job) {
  jobs.delete(job); clear(job)
  job.v = job.ref ? 0 : time
  const value = isolate(job.fn || job, job)
  wire(job, 0)
  if (!job.fn) return value
  if (dynamic(value)) (job.kids ??= new Set()).add(value)
}
function stale(job) {
  return job.dirty || !job.v || job.v !== time && !job.subs?.size &&
    job.deps.some(e => e[0].v > job.v || e[0].deps && stale(e[0]) ||
      e.some((k, i) => i > 1 && e[0].rev?.[k] > job.v))
}
function memo(job) {
  const cold = !job.subs?.size
  if (stale(job)) {
    if (cold) job.deps = []
    job.dirty = 1
    try { job.value = execute(job); job.dirty = 0 }
    finally { if (cold && (!scope?.v || job.dirty)) wire(job, -1) }
  } else if (cold && scope?.v) wire(job, 1)
  track(job)
  return job.value
}

// A ref runs after insertion without tracking reads. A boundary owns its fallback.
export function effect(fn, mode) {
  const parent = scope?.fail, job = { fn, deps: [], fail: parent, ref: mode === 1 }
  const stop = own(() => {
    wire(job, -1); job.deps = []
    jobs.delete(job); clear(job)
  })
  if (job.ref) {
    jobs.add(job); emit()
  } else if (mode) {
    job.fail = error => {
      job.fail = parent
      job.fn = () => mode(error)
      time++
      if (scope) execute(job)
      else refresh(job)
    }
    refresh(job)
  } else {
    try { execute(job) } catch (e) { stop(); throw e }
  }
  return stop
}
function refresh(job) { attempt(execute, job) }
export function selector(read) {
  const ids = new Map()
  let value
  return id => {
    if (!scope?.fn || !scope.v) return id === read()
    if (!ids.size) ids.stop = isolate(() => effect(() => {
      const next = read()
      if (value !== next) {
        notify(ids.get(value))
        notify(ids.get(value = next))
      }
    }))
    if (!ids.has(id)) ids.set(id, { ids, id })
    track(ids.get(id))
    return id === value
  }
}

export function onTrace(cb) {
  listeners.add(cb)
  return own(() => listeners.delete(cb))
}
function emit(record) {
  if (record) events.push(record)
  if (pending) return
  pending = 1
  queueMicrotask(() => {
    const start = performance.now()
    jobs.forEach(refresh)
    pending = 0
    if (events.length) {
      const stats = freeze({ subscriptions: active, ms: performance.now() - start })
      for (const record of events.splice(0)) for (const cb of listeners) attempt(cb, record, stats)
    }
  })
}
export const subscriptions = () => active

// Stores and undo stacks are local to a trace. The scheduler and inspector are shared.
const sources = new WeakMap()
const object = x => typeof x === 'object' && x
const raw = x => sources.get(x) ?? x
const plain = [null, Object.prototype, Array.prototype]
const freeze = Object.freeze, desc = Object.getOwnPropertyDescriptor
let serial = 0
export function createTrace(origin) {
  const past = [], future = [], stores = new Map()
  let batch, limit = 100
  const history = freeze({
    get limit() { track(past); return limit },
    set limit(n) {
      if (n !== n >>> 0) throw RangeError()
      limit = n
      past.splice(0, past.length - limit)
      future.splice(0, future.length + past.length - limit)
      notify(past)
    },
    get undoCount() { track(past); return past.length },
    get redoCount() { track(past); return future.length },
    get canUndo() { return !!this.undoCount },
    get canRedo() { return !!this.redoCount },
    get nextRedo() { track(past); return future.at(-1)?.record },
    get entries() { track(past); return freeze(past.map(a => a.record)) }
  })
  function forget(owner) {
    for (const stack of [past, future])
      for (let i = stack.length; i--;)
        if (stack[i].some(op => op.owner === owner)) {
          stack.splice(i, 1); notify(past)
        }
  }
  function publish(type, label, ops, back) {
    const patches = ops.map(op => op.patch(back))
    const record = freeze({ type, origin, id: ++serial, label, timestamp: Date.now(), patches: freeze(patches) })
    if (listeners.size) emit(record)
    return record
  }

  function tx(label, fn) {
    const outer = batch, ops = batch ??= [], start = ops.length
    try {
      const result = fn()
      if (result?.then) throw TypeError()
      if (!outer && ops.length) {
        ops.record = publish('tx', label, ops)
        if (past.push(ops) > limit) past.shift()
        future.length = 0; notify(past)
      }
      return result
    } catch (error) {
      const failed = ops.splice(start)
      for (const op of failed.toReversed()) op(1)
      publish('rollback', label, failed)
      throw error
    } finally { batch = outer }
  }
  function move(src, dst, back) {
    if (!src.length || batch) return false
    const entry = src.pop(), ops = back ? entry.toReversed() : entry
    for (const op of ops) op(back)
    dst.push(entry); notify(past)
    publish(back ? 'undo' : 'redo', entry.record.label, ops, back)
    return true
  }
  const undo = () => move(past, future, 1)
  const redo = () => move(future, past, 0)

  function snapshot(x, seen) {
    if (!object(x)) return dynamic(x) ? x.name : x
    x = raw(x)
    if (!plain.includes(Object.getPrototypeOf(x))) {
      try { return structuredClone(x) } catch { return String(x) }
    }
    seen ??= new Map()
    if (seen.has(x)) return seen.get(x)
    const copy = Array.isArray(x) ? Array(x.length) : {}
    seen.set(x, copy)
    for (const k of Object.keys(x)) if (!desc(x, k).get) copy[k] = snapshot(x[k], seen)
    return freeze(copy)
  }
  const getStores = () => snapshot(Object.fromEntries(stores))
  function link(child, parent, key) {
    if (!child) return
    for (let p = parent; p; p = p.p) if (child === p) return
    child.p = parent; child.k = key
  }

  function store(initial, name = 'store' + ++serial) {
    const cache = new WeakMap()
    // All proxies of one store share their traps.
    class Node {
      fields = Object.create(null)
      get(obj, k) {
        const getter = k in obj && (this.fields[k] ??= desc(obj, k)?.get?.bind(this.ref) || 0)
        if (getter) return memo(getter)
        track(this, k)
        return wrap(obj[k], this, k)
      }
      set(o, k, v) { return change(this, o, k, raw(v), true) }
      deleteProperty(o, k) { return change(this, o, k, undefined, false) }
      has(o, k) { track(this, k); return k in o }
      ownKeys(o) { track(this); return Reflect.ownKeys(o) }
    }
    function wrap(x, parent, k) {
      if (!object(x)) return x
      x = raw(x)
      let node = cache.get(x)
      if (!node) {
        if (!plain.includes(Object.getPrototypeOf(x))) return x
        node = new Node()
        sources.set(node.ref = new Proxy(x, node), x)
        cache.set(x, node)
      }
      link(node, parent, k)
      return node.ref
    }

    function change(node, obj, k, v, exists) {
      const old = raw(obj[k]), prop = desc(obj, k), had = !!prop
      if (had === exists && Object.is(old, v)) return true
      if (Array.isArray(obj)) {
        if (k === 'length' && +v === (v >>> 0)) {
          for (let i = obj.length; i > v;) delete node.ref[--i]
        } else if (exists && typeof k === 'string' && +k >= obj.length &&
                   +k < 4294967295 && String(k >>> 0) === k) node.ref.length = +k + 1
      }
      function apply(back) {
        const val = back ? old : v
        if (back ? had : exists) {
          if (back && !exists) Object.defineProperty(obj, k, prop)
          else obj[k] = val
          link(cache.get(val), node, k)
        } else delete obj[k]
        notify(node, k)
        if (had !== exists) {
          notify(node.fields[k]); delete node.fields[k]
          notify(node)
        }
      }
      apply()
      if (batch || listeners.size) {
        let path = String(k)
        for (let p = node; p; p = p.p) path = String(p.k) + '.' + path
        const a = snapshot(old), b = snapshot(v)
        apply.patch = back => freeze({ path, oldVal: back ? b : a, newVal: back ? a : b })
        apply.owner = cache
        if (batch) batch.push(apply)
        else publish('write', path, [apply])
      }
      return true
    }
    stores.set(name, initial)
    own(() => {
      forget(cache)
      if (stores.get(name) === initial) stores.delete(name)
    })
    return wrap(initial, null, name)
  }
  return { store, history, undo, redo, tx, getStores }
}
export const { store, history, undo, redo, tx, getStores } = createTrace()

// The HTML and SVG variants of a literal use its cooked and raw arrays as cache keys.
const cache = new WeakMap(), view = Symbol()
const dynamic = x => typeof x === 'function'
export function each(list, key, render) {
  return { [view](end) {
    // A generation stamp lets permutations reuse the map and skip the removal scan.
    const rows = new Map()
    own(() => rows.forEach(clear))
    effect(() => {
      const length = rows.size, order = []
      const turn = ++time
      for (const data of list()) {
        const id = key(data, order.length)
        let row = rows.get(id)
        if (!row) rows.set(id, row = {})
        if (row.stamp === turn) throw Error(id)
        row.stamp = turn
        if (!row.start || row.data !== data) {
          clear(row); row.data = data
          const frag = isolate(() => build(render(data), end, row), row)
          if (frag) {
            shift(row)
            if (frag.childNodes.length !== 1 || !frag.firstElementChild) frag.prepend(new Text())
            row.start = frag.firstChild; row.last = frag.lastChild; row.i = -1
          }
        }
        order.push(row)
      }
      if (rows.size > order.length) {
        for (const [id, row] of rows) if (row.stamp !== turn) {
          rows.delete(id); clear(row); shift(row)
        }
      }
      reorder(length, order, end)
    })
  } }
}

function compile(parts, svg, token) {
  const t = document.createElement('template'), sites = []
  // Only insert tokens, never user values. Comments survive the HTML table insertion modes.
  const src = parts.reduce((s, part, i) => {
    const id = '\x01' + --i + '\x01'
    return s + (/<[a-z](?:[^'"<>]|"[^"]*"|'[^']*')*(?:"[^"]*|'[^']*)?$/i.test(s) ? id + (/^\/>/.test(part) ? ' ' : '') : '<!--' + id + '-->') + part
  })
  t.innerHTML = svg ? '<svg>' + src + '</svg>' : src
  const dom = sites.dom = t.content
  if (svg) dom.replaceChildren(...dom.firstChild.childNodes)
  function visit(n, path) {
    for (const a of n.nodeType === 8 ? [n] : [...n.attributes || []]) {
      const bits = a.nodeValue.split(/\x01(\d+)\x01/)
      if (bits.length < 3) continue
      let key = a.name
      if (key?.[0] === '.') key = parts[bits[1]].match(/\.[^\s=]+(?=\s*=)/g).at(-1)
      sites.push([path, key, bits])
      if (!key) n.replaceWith(new Text())
      else n.removeAttributeNode(a)
    }
    path += '0'
    for (const child of n.childNodes) {
      visit(child, path); path += '1'
    }
  }
  visit(dom, '')
  cache.set(token, sites)
  return sites
}
export function html(parts, ...values) { values[view] = parts; return values }
function write(el, key, value) {
  if (key[0] === '?') el.toggleAttribute(key.slice(1), !!value)
  else if (key[0] === '.') el[key.slice(1)] = value
  else if (value == null) el.removeAttribute(key)
  else el.setAttribute(key, value)
}
function blend(bits, values, init) {
  let text = bits[0]
  for (let i = 1; i < bits.length; i += 2) {
    let v = values[bits[i]]
    if (dynamic(v)) {
      if (init) return v
      v = v()
    }
    if (bits.length === 3 && !text && !bits[2]) return v
    text += (v ?? '') + bits[i + 1]
  }
  return text
}

function build(values, end, row = {}) {
  const host = end.parentNode, parts = values[view]
  const svg = host.ownerSVGElement !== undefined && host.tagName !== 'foreignObject'
  const token = svg ? parts.raw : parts
  const plan = cache.get(token) || compile(parts, svg, token)
  let frag, live
  if (plan !== row.plan) {
    row.plan = plan
    frag = plan.dom.cloneNode(true)
    row.nodes = plan.map(site => {
      let n = frag
      for (const step of site[0]) n = step === '0' ? n.firstChild : n.nextSibling
      return n
    })
  }
  for (let j = 0; j < plan.length; j++) {
    const [, key, bits] = plan[j], el = row.nodes[j], value = blend(bits, values, 1)
    if (!key) show(el, value)
    else if (key[0] === '@') {
      el.addEventListener(key.slice(1), value)
      own(() => el.removeEventListener(key.slice(1), value))
    } else if (key === 'ref') effect(() => value(el), 1)
    else if (dynamic(value)) (live ??= [])[j] = view
    else write(el, key, value)
  }
  // Compare the model's last value, not a control the user just edited before its change event.
  if (live) effect(() => {
    for (const j in live) {
      const [, key, bits] = plan[j], value = blend(bits, values)
      if (live[j] !== value) write(row.nodes[j], key, live[j] = value)
    }
  })
  return frag
}
function show(end, v) {
  if (dynamic(v)) return effect(() => show(end, v()))
  const plan = v?.[view]
  end.data = plan ? '' : v ?? ''
  if (!plan) return
  const start = new Text()
  end.before(start)
  own(() => {
    while (start.nextSibling && start.nextSibling !== end) start.nextSibling.remove()
    start.remove()
  })
  if (dynamic(plan)) plan(end)
  else end.before(build(v, end))
}
export function boundary(render, fallback) {
  return { [view](end) {
    effect(() => show(end, render()), e => show(end, fallback(e)))
  } }
}
export function mount(container, fn) {
  const end = new Text()
  container.replaceChildren(end)
  const stop = effect(() => show(end, fn()))
  return () => { stop(); end.remove() }
}

// Only the unmatched middle needs the longest increasing subsequence of old positions.
function reorder(length, rows, before) {
  let lo = 0, hi = rows.length - 1
  while (rows[lo]?.i === lo) lo++
  while (hi >= lo && length && rows[hi].i === --length) before = rows[hi--].start
  const ends = [], back = []
  for (let i = lo; i <= hi; i++) {
    const index = rows[i].i
    if (index < 0) continue
    let a = 0, b = ends.length
    while (a < b) {
      const m = (a + b) >> 1
      if (rows[ends[m]].i < index) a = m + 1
      else b = m
    }
    back[i] = ends[a - 1]; ends[a] = i
  }
  let stay = ends.at(-1)
  for (let i = hi; i >= lo; i--) {
    if (i === stay) stay = back[i]
    else shift(rows[i], before)
    before = rows[i].start
  }
  for (let i = lo; i < rows.length; i++) rows[i].i = i
}
function shift({ start, last }, before) {
  for (let n = start; n;) {
    const next = n !== last && n.nextSibling
    // Clones may still belong to a detached fragment. Only move live siblings atomically.
    const parent = before?.parentNode
    if (!before) n.remove()
    else if (parent.moveBefore && n.parentNode === parent) parent.moveBefore(n, before)
    else before.before(n)
    n = next
  }
}
