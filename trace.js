// Scope fields: c cleanups, f error handler, e dependency edges, q memo inputs, v read version.
// Source fields: j/a and b/d observer–edge pairs, u other observers.
// r tracks revisions, g caches own getters and i identifies an active array traversal.
let scope, time = 1, active = 0, pending
const jobs = new Set(), events = [], listeners = new Set()

export function own(fn, owner = scope) {
  if (!owner) return fn
  const group = (owner.c ??= new Set())
  function stop() {
    if (group.delete(stop)) fn()
  }
  group.add(stop)
  return stop
}
function attempt(fn, a, b) {
  try {
    fn(a, b)
  } catch (e) {
    const handler = a?.f ?? reportError
    handler(e)
  }
}
function children(s) {
  s.c?.forEach(fn => attempt(fn))
  s.c = null
}
function clear(s) {
  jobs.delete(s)
  s.v = 0
  prune(s)
  children(s)
}

export function isolate(fn, s) {
  const prev = scope
  scope = s
  if (prev?.f && object(s)) s.f ??= prev.f
  try {
    return fn()
  } catch (error) {
    if (s) clear(s)
    throw error
  } finally {
    scope = prev
  }
}

// An edge [source, next, version, ...keys] belongs to one observer and one source.
// A list and a row can share a source without allocating a Map. Extra readers use the Map.
// Reuse each surviving edge and keep only distinct keys for the current version.
export function track(s, k = view) {
  if (!scope || (s.i === scope && (k === 'length' || index(k)))) return
  // A getter or retained slot collects unique revisions, then forwards them to its reader.
  if (scope.q) return scope.q.add(((s.r ??= dict())[k] ??= { s, k }))
  // A first text read uses its own binding array as scratch space (see project).
  if (Array.isArray(scope)) return scope.push(s, k)
  if (!scope.v) return
  const edge = s.j === scope ? s.a : s.b === scope ? s.d : s.u?.get(scope)
  if (!edge) {
    const entry = (scope.e = [s, scope.e, scope.v, k])
    if (!s.j) {
      s.j = scope
      s.a = entry
    } else if (!s.b) {
      s.b = scope
      s.d = entry
    } else (s.u ??= new Map()).set(scope, entry)
    active++
  } else {
    if (edge[2] !== scope.v) {
      edge[2] = scope.v
      edge.length = 3
      edge.wide?.clear()
    }
    // Object.values() can read thousands of fields from a single source. Move the
    // keys to a reusable Set at 32 distinct reads to avoid quadratic scanning.
    if (edge.wide) edge.wide.add(k)
    else if (!edge.includes(k, 3)) {
      edge.push(k)
      if (edge.length === 3 + 32) edge.wide = new Set(edge.splice(3))
    }
  }
}

export function notify(s, k = view) {
  time++
  if (s?.r?.[k]) s.r[k].v = time
  function schedule(e, j) {
    if (j !== scope && (e.wide ? e.wide.has(k) : e.includes(k, 3))) jobs.add(j)
  }
  if (s?.j) schedule(s.a, s.j)
  if (s?.b) schedule(s.d, s.b)
  s?.u?.forEach(schedule)
  if (jobs.size) emit()
}
function prune(job) {
  let e = job.e
  job.e = null
  while (e) {
    const [s, next] = e
    if (e[2] === job.v) {
      e[1] = job.e
      job.e = e
    } else {
      if (s.j === job) s.j = s.a = null
      else if (s.b === job) s.b = s.d = null
      else s.u.delete(job)
      if (!s.j && !s.b && !s.u?.size && s.m?.delete(s.k) && !s.m.size) s.m.f = s.m.f()
      active--
    }
    e = next
  }
}

// A grouped template keeps its own events and branch cleanups across text updates.
function execute(job) {
  const prior = job.e
  if (job.h) children(job)
  job.v = job.r ? 0 : time
  const value = isolate(job.h || update, job)
  if (prior) prune(job)
  if (dynamic(value)) own(value, job)
}

// Only retained slots and getters consult previous versions. A new scalar owns no watcher.
function memo(job, read = job, el) {
  try {
    if (job.v !== time && (!job.v || job.q.values().some(e => e.v > job.v))) {
      children(job)
      // Selectors inside a text slot subscribe by value. A getter reads its input directly.
      job.v = el
      job.q = new Set()
      job.d = isolate(() => {
        const v = read()
        if (el) show(el, v)
        else return v
      }, job)
    }
    job.v = time
  } finally {
    if (scope) job.q.forEach(e => track(e.s, e.k))
  }
  return job.d
}

// A ref runs after insertion without tracking reads. A boundary owns its fallback.
export function effect(fn, mode) {
  const parent = scope?.f,
    job = { h: fn, f: parent, r: mode === 1 }
  if (job.r) {
    jobs.add(job)
    emit()
  } else if (mode) {
    job.f = error => {
      job.f = parent
      job.h = () => mode(error)
      time++
      if (scope) execute(job)
      else refresh(job)
    }
    refresh(job)
  } else execute(job)
  return own(() => clear(job))
}
// Dequeue only scheduled work. A newly created row has never been queued.
function refresh(job) {
  jobs.delete(job)
  attempt(execute, job)
}

export function selector(read) {
  const ids = new Map()
  let value
  return id => {
    if (!scope?.v && !Array.isArray(scope)) return id === read()
    // m and k point back to the selector map and key. f stops its shared watcher.
    ids.f ??= isolate(() =>
      effect(() => {
        const next = read()
        if (value !== next) {
          notify(ids.get(value))
          notify(ids.get((value = next)))
        }
      })
    )
    if (!ids.has(id)) ids.set(id, { m: ids, k: id, j: null, a: null })
    track(ids.get(id))
    return id === value
  }
}

export function onTrace(cb) {
  const set = listeners.add(cb)
  return own(() => set.delete(cb))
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
      const stats = freeze({ ms: performance.now() - start, subscriptions: active })
      for (const record of events.splice(0)) for (const cb of listeners) attempt(cb, record, stats)
    }
  })
}
export const subscriptions = () => active

// Stores and undo stacks are local to a trace. The scheduler and inspector are shared.
const sources = new WeakMap()
// Canonical array indices omit 2^32-1 (the only uint32 whose bitwise complement is zero).
const array = Array.prototype,
  iter = Symbol.iterator,
  index = k => typeof k === 'string' && String(k >>> 0) === k && ~k
const loops = new Map()
// Keep the proxy as the native receiver. Callbacks, sparse holes, early exit and reduce's
// initial accumulator retain their normal semantics. Nested observers still track by index.
for (const method of [array.filter, array.map, array.reduce, array.forEach, array.some, array.every, array.find]) {
  loops.set(method, function (...args) {
    const source = scope && Array.isArray(this) && sources.get(raw(this))
    if (!source) return method.apply(this, args)
    track(source, iter)
    const prior = source.i
    source.i = scope
    try {
      return method.apply(this, args)
    } finally {
      source.i = prior
    }
  })
}
const object = x => typeof x === 'object' && x
const id = Symbol()
export const raw = x => x?.[id] ?? x
const plain = [null, Object.prototype, array]
const freeze = Object.freeze,
  desc = Object.getOwnPropertyDescriptor,
  // A shared, keyless prototype keeps tables small and leaves even "constructor" available.
  empty = freeze(Object.create(null)),
  dict = () => Object.create(empty)
let serial = 0
export function createTrace(origin) {
  // A stack entry stores its trace record in b. Each reversible op carries a patch factory p and owner o.
  const past = [],
    future = [],
    stores = new Map()
  let batch,
    limit = 100
  const history = freeze({
    get limit() {
      track(past)
      return limit
    },
    set limit(n) {
      if (n !== n >>> 0) throw RangeError()
      limit = n
      past.splice(0, past.length - n)
      future.splice(0, future.length + past.length - n)
      notify(past)
    },
    get undoCount() {
      track(past)
      return past.length
    },
    get redoCount() {
      track(past)
      return future.length
    },
    get canUndo() {
      return this.undoCount > 0
    },
    get canRedo() {
      return this.redoCount > 0
    },
    get nextRedo() {
      return future[this.redoCount - 1]?.b
    },
    get entries() {
      track(past)
      return freeze(past.map(a => a.b))
    }
  })
  function publish(type, label, ops, back) {
    const record = freeze({
      type,
      origin,
      id: ++serial,
      label,
      timestamp: Date.now(),
      patches: freeze(ops.map(op => op.p(back)))
    })
    if (listeners.size) emit(record)
    return record
  }

  function tx(label, fn) {
    const outer = batch,
      ops = (batch ??= []),
      start = ops.length
    try {
      const result = fn()
      if (result?.then) throw TypeError()
      if (!outer && ops.length) {
        ops.b = publish('tx', label, ops)
        if (past.push(ops) > limit) past.shift()
        future.length = 0
        notify(past)
      }
      return result
    } catch (error) {
      const failed = ops.splice(start)
      failed.toReversed().forEach(op => op(1))
      publish('rollback', label, failed)
      throw error
    } finally {
      batch = outer
    }
  }
  function move(src, dst, back) {
    if (!src.length || batch) return false
    const entry = src.pop(),
      ops = back ? entry.toReversed() : entry
    ops.forEach(op => op(back))
    dst.push(entry)
    notify(past)
    publish(back ? 'undo' : 'redo', entry.b.label, ops, back)
    return true
  }

  // The same cycle-safe walk can also index paths after a move through another store.
  function snapshot(x, seen, path) {
    if (!object(x)) return dynamic(x) ? x.name : x
    x = raw(x)
    if (!plain.includes(Object.getPrototypeOf(x))) {
      if (path != null) return
      try {
        return structuredClone(x)
      } catch {
        return String(x)
      }
    }
    seen ??= new Map()
    if (seen.has(x)) return seen.get(x)
    const copy = path ?? (Array.isArray(x) ? Array(x.length) : {})
    seen.set(x, copy)
    for (const k of Object.keys(x))
      if (!desc(x, k).get) {
        if (path != null) snapshot(x[k], seen, path + '.' + k)
        else copy[k] = snapshot(x[k], seen)
      }
    return freeze(copy)
  }
  const getStores = () => snapshot(Object.fromEntries(stores))

  function store(initial, name = 'store' + ++serial) {
    const cache = new WeakMap()
    // s is shared by raw identity. Each store keeps its own proxy a, path p/k and accessors m.
    // Iteration uses one revision for membership and order. Keep the receiver for index getters.
    function* values() {
      const xs = raw(this),
        node = cache.get(xs)
      track(node.s, iter)
      for (let i = 0; i < xs.length; i++) yield wrap(Reflect.get(xs, i, this), node, i)
    }
    class Node {
      get(obj, k, receiver) {
        if (k === id) return obj
        const s = this.s
        track(s, k)
        if (Array.isArray(obj) && (k === 'length' || index(k))) return wrap(Reflect.get(obj, k, receiver), this, k)
        // Share descriptor lookups across proxies, but bind getters to the local receiver.
        // A missing key has no descriptor to cache. Adding or removing a key invalidates it.
        const getters = s.g ??= dict()
        let get = getters[k]
        if (get === undefined) {
          const prop = desc(obj, k)
          if (prop) get = getters[k] = prop.get || false
        }
        if (get) return memo(((this.m ??= dict())[k] ??= get.bind(receiver)))
        const v = obj[k]
        if (!dynamic(v)) return wrap(v, this, k)
        if (v === array.values) return values
        if (v === array.indexOf || v === array.includes || v === array.lastIndexOf)
          return ((this.m ??= dict())[k] ??= function (x, ...args) {
            return v.call(this, wrap(x), ...args)
          })
        return loops.get(v) || v
      }
      path(paths) {
        if (!this.p) return name
        if (raw(this.p.s.x[this.k]) === this.s.x) return this.p.path() + '.' + String(this.k)
        snapshot(initial, (paths = new Map()), name)
        return paths.get(this.s.x) ?? name + '.?'
      }
      set(o, k, v) {
        return change(this, o, k, raw(v), true)
      }
      deleteProperty(o, k) {
        return change(this, o, k)
      }
      has(o, k) {
        track(this.s, k)
        return k in o
      }
      ownKeys(o) {
        track(this.s)
        return Reflect.ownKeys(o)
      }
    }
    function wrap(x, parent, k) {
      if (!object(x)) return x
      x = raw(x)
      let node = cache.get(x)
      if (!node) {
        if (!plain.includes(Object.getPrototypeOf(x))) return x
        node = new Node()
        node.s = sources.get(x) || { x, j: null, a: null, b: null, d: null, g: null }
        sources.set(x, node.s)
        node.a = new Proxy(x, node)
        cache.set(x, node)
      } else {
        for (let p = parent; p; p = p.p) if (p === node) return node.a
      }
      if (parent) {
        node.k = k
        node.p = parent
      }
      return node.a
    }

    function change(node, obj, k, v, exists = false) {
      const prop = desc(obj, k),
        had = !!prop,
        old = raw(obj[k]),
        s = node.s
      const indexed = Array.isArray(obj) && (k === 'length' || index(k))
      if (indexed && exists) {
        if (k === 'length') {
          v = +v
          // Keep pop constant-time. Longer truncations must restore non-enumerable indices on undo.
          if (v < old && v === v >>> 0) {
            for (const i of old === v + 1 ? [v + ''] : Reflect.ownKeys(obj))
              if (index(i) && i >= v) delete node.a[i]
          }
        } else if (+k >= obj.length) node.a.length = +k + 1
      }
      if (Object.is(old, v) && had === exists) return true
      function apply(back) {
        if (back && had) Object.defineProperty(obj, k, prop)
        else if (back || !exists) delete obj[k]
        else obj[k] = v
        if (s.g && had !== exists && !indexed) delete s.g[k]
        notify(s, k)
        if (indexed) notify(s, iter)
        if (had !== exists) notify(s)
      }
      apply()
      if (batch || listeners.size) {
        // A retained proxy can outlive a move in another store. Only reindex a broken chain.
        const path = node.path() + '.' + String(k)
        const a = snapshot(old),
          b = snapshot(v)
        apply.p = back => freeze({ path, oldVal: back ? b : a, newVal: back ? a : b })
        apply.o = cache
        if (batch) batch.push(apply)
        else publish('write', path, [apply])
      }
      return true
    }
    stores.set(name, initial)
    own(() => {
      for (const stack of [past, future])
        for (let i = stack.length; i--; )
          if (stack[i].some(op => op.o === cache)) {
            stack.splice(i, 1)
            notify(past)
          }
      if (stores.get(name) === initial) stores.delete(name)
    })
    return wrap(initial)
  }
  return {
    store,
    history,
    undo: () => move(past, future, 1),
    redo: () => move(future, past, 0),
    tx,
    getStores
  }
}
export const { store, history, undo, redo, tx, getStores } = createTrace()

// The HTML and SVG variants of a literal use its cooked and raw arrays as cache keys.
const cache = new WeakMap(),
  view = Symbol()
const dynamic = x => typeof x === 'function'
export function each(list, key, render) {
  return {
    [view](end) {
      // A generation stamp g lets permutations reuse d (the data) without scanning removed rows.
      const rows = new Map()
      own(() => rows.forEach(clear))
      effect(() => {
        const order = [],
          length = rows.size
        // Keep the real parent on end for SVG. Insert every initial row together after binding.
        const first = length ? null : new DocumentFragment()
        for (const data of list()) {
          const id = key(data, order.length)
          let row = rows.get(id)
          if (row?.g === order) throw Error(id)
          if (!row || row.d !== data) {
            if (row) clear(row)
            else {
              // Allocate the node range, binding state and ordering fields together.
              row = { a: null, b: null, d: null, t: null, n: null, e: null, g: null, i: -1, v: 0 }
              rows.set(id, row)
            }
            row.d = data
            const frag = isolate(() => build(render(data), end, row), row)
            if (frag) {
              shift(row)
              if (frag.nodeType === 1) row.a = row.b = frag
              else {
                row.a = frag.firstChild
                row.b = frag.lastChild
              }
              row.i = first ? order.length : -1
              first?.append(frag)
            }
          }
          row.g = order
          order.push(row)
        }
        if (rows.size > order.length)
          rows.forEach((row, id) => {
            if (row.g !== order) {
              rows.delete(id)
              clear(row)
              shift(row)
            }
          })
        if (first) end.before(first)
        else reorder(length, order, end)
      })
    }
  }
}

function compile(parts, svg, token) {
  const t = document.createElement('template'),
    sites = []
  // Only insert tokens, never user values. Comments survive the HTML table insertion modes.
  const src = parts.reduce((s, part, i) => {
    const id = '\x01' + --i + '\x01'
    return (
      s +
      (/<[a-z](?:[^'"<>]|"[^"]*"|'[^']*')*(?:"[^"]*|'[^']*)?$/i.test(s)
        ? id + (/^\/>/.test(part) ? ' ' : '')
        : '<!--' + id + '-->') +
      part
    )
  })
  t.innerHTML = svg ? '<svg>' + src + '</svg>' : src
  let dom = t.content
  if (svg) dom.replaceChildren(...dom.firstChild.childNodes)
  if (dom.childNodes.length === 1 && dom.firstElementChild) dom = dom.firstChild
  else dom.prepend(new Text())
  sites.dom = dom
  // Each step either follows a DOM link or binds the current node. The link names
  // below are compiler constants, never strings taken from a binding.
  function visit(n) {
    for (const a of n.nodeType === 8 ? [n] : [...(n.attributes || [])]) {
      const bits = a.nodeValue.split(/\x01(\d+)\x01/)
      if (bits.length < 3) continue
      let key = a.name
      if (key?.[0] === '.') key = parts[bits[1]].match(/\.[^\s=]+(?=\s*=)/g).pop()
      if (key) n.removeAttribute(a.name)
      else if (n.parentNode.childNodes.length === 1) {
        sites.pop()
        n.remove()
      } else n.replaceWith(new Text())
      sites.push([key, bits.length === 3 && !bits[0] && !bits[2] ? +bits[1] : bits])
    }
    for (const child of n.childNodes) {
      sites.push(child.previousSibling ? 'nextSibling' : 'firstChild')
      visit(child)
      // Return only from an actual descent. No final jump beyond the template root.
      if (child.firstChild) sites.push('parentNode')
    }
  }
  visit(dom)
  cache.set(token, sites)
  return sites
}

export function html(parts, ...values) {
  return { [view]: parts, v: values }
}
function write(el, key, value) {
  if (!key) show(el, value)
  else if (key[0] === '?') el.toggleAttribute(key.slice(1), !!value)
  else if (key[0] === '.') el[key.slice(1)] = value
  else if (value == null) el.removeAttribute(key)
  else el.setAttribute(key, value)
}
function blend(bits, values) {
  const args = bits.map((v, i) => (i % 2 ? values[v] : v))
  return args.some(dynamic) ? () => args.map(v => (dynamic(v) ? v() : v)).join('') : args.join('')
}

function build(item, end, row = {}) {
  if (item.nodeType) {
    // The same key can change from a template to a native node. Drop the old element references.
    row.n = row.t = null
    return item
  }
  const parts = item[view],
    values = item.v
  const host = end.parentNode
  const svg = host instanceof SVGElement && host.tagName !== 'foreignObject'
  const token = svg ? parts.raw : parts
  const plan = cache.get(token) || compile(parts, svg, token)
  let frag, live
  if (plan !== row.t) {
    row.t = plan
    frag = plan.dom.cloneNode(true)
  }
  let cursor = frag ?? (row.a === row.b ? row.a : { firstChild: row.a })
  for (const site of plan) {
    if (!object(site)) {
      cursor = cursor[site]
      continue
    }
    const [key, bits] = site,
      value = object(bits) ? blend(bits, values) : values[bits]
    const el = cursor
    if (key?.[0] === '@') {
      el.addEventListener(key.slice(1), value)
      own(() => el.removeEventListener(key.slice(1), value))
    } else if (!dynamic(value)) write(el, key, value)
    else if (key === 'ref') effect(() => value(el), 1)
    else (live ??= []).push(view, el, key, value)
  }
  // Each entry holds the last value, target, key and reader (or its retained branch).
  row.n = live
  if (live) {
    if (row !== scope) own(() => clear(row))
    execute(row)
  }
  return frag
}
// The spare tail of the current binding array is a temporary list of source/key pairs.
// Reading once is enough to decide whether a value needs a lifetime of its own.
function collect(live, n) {
  for (let j = n; j < live.length; j += 2) track(live[j], live[j + 1])
}
function project(live, i, read, el) {
  const n = live.length
  try {
    const value = isolate(read, live)
    if (live.c || (object(value) && value[view])) return retain(live, i, el, value, n)
    return value
  } finally {
    // A promoted branch has already adopted these reads in retain().
    if (live[i + 3] === read) collect(live, n)
    live.length = n
  }
}
function retain(live, i, el, value, n) {
  const slot = { h: live[i + 3] }
  live[i + 3] = slot
  live[i] = view // Drop the old scalar. The branch now owns the node.
  own(() => clear(slot))
  // Adopt resources registered during the initial read. Replaying the read here
  // would build a second subtree and duplicate its side effects.
  memo(slot, () => {
    slot.c = live.c
    live.c = null
    collect(live, n)
    return value
  }, el)
  return view
}
function update() {
  const live = scope.n
  for (let i = 0; i < live.length; i += 4) {
    const el = live[i + 1],
      key = live[i + 2],
      read = live[i + 3]
    if (!dynamic(read)) {
      memo(read, read.h, el)
      continue
    }
    const value = key ? read() : project(live, i, read, el)
    if (live[i] !== value) {
      if (key) write(el, key, value)
      // On first paint textContent creates a sole child in one native operation.
      // Subsequent edits preserve its identity. Mixed content already has a Text anchor.
      else if (live[i] === view) el.textContent = value
      else {
        const text = el.firstChild || el
        if (text.nodeType === 3) text.data = value ?? ''
        else el.textContent = value
      }
      live[i] = value
    }
  }
}
function show(end, v) {
  const plan = object(v) && v[view]
  if (plan && end.nodeType === 1) end.replaceChildren((end = new Text()))
  end.textContent = plan ? '' : (v ?? '')
  if (!plan) return
  const start = new Text()
  end.before(start)
  own(() => shift({ a: start, b: end.previousSibling }))
  if (dynamic(plan)) plan(end)
  else end.before(build(v, end))
}

export function boundary(render, fallback) {
  return {
    [view](end) {
      effect(
        () => show(end, render()),
        e => show(end, fallback(e))
      )
    }
  }
}

export function mount(container, fn) {
  const end = new Text()
  container.replaceChildren(end)
  const stop = effect(() => show(end, fn()))
  return () => {
    // A root owns its container. Detach it in one operation before unwiring children.
    if (end.parentNode) container.replaceChildren()
    stop()
  }
}

// Only the unmatched middle needs the longest increasing subsequence of old positions.
function reorder(n, rows, before) {
  let lo = 0,
    hi = rows.length
  while (rows[lo]?.i === lo) lo++
  while (hi > lo && n && rows[hi - 1].i === --n) {
    const r = rows[--hi]
    r.i = hi
    before = r.a
  }
  const ends = []
  for (let i = lo; i < hi; i++) {
    const r = rows[i]
    if (r.i < 0) continue
    let a = 0,
      b = ends.length
    while (a < b) {
      const m = (a + b) >> 1
      if (r.i > ends[m].i) a = m + 1
      else b = m
    }
    r.l = ends[a - 1]
    ends[a] = r
  }
  let stay = ends.pop()
  while (hi > lo) {
    const r = rows[--hi]
    if (stay === r) stay = r.l
    else shift(r, before)
    r.l = null
    r.i = hi
    before = r.a
  }
}
// Row fields: a/b delimit the live nodes; i is the previous position, n/t the sites and plan.
function shift({ a: start, b: last }, before) {
  for (let n = start; n; ) {
    const parent = before?.parentNode
    const next = n !== last && n.nextSibling
    // Clones may still belong to a detached fragment. Only move live siblings atomically.
    if (!before) n.remove()
    else if (parent.moveBefore && n.parentNode === parent) parent.moveBefore(n, before)
    else before.before(n)
    n = next
  }
}
