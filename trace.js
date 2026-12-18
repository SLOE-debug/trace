// Scope fields: c cleanup set, f error handler, e dependency edges, u subscribers, r key revisions, v read version.
let scope, time = 1, active = 0, pending
const jobs = new Set(), events = [], listeners = new Set()
export function own(fn) {
  if (!scope) return fn
  const group = scope.c ??= new Set()
  function stop() { if (group.delete(stop)) fn() }
  group.add(stop)
  return stop
}
function attempt(fn, a, b) {
  try { fn(a, b) } catch (e) { (a?.f || reportError)(e) }
}
function clear(s) { s.c?.forEach(fn => attempt(fn)); s.c = null }
export function isolate(fn, s) {
  const prev = scope
  scope = s
  if (s && !s.e) s.f = prev?.f
  try { return fn() } finally { scope = prev }
}

// An edge is [source, last read version, ...keys]. Stable reads reuse the same array.
export function track(s, k) {
  if (!scope?.v) return
  const users = s.u ??= new Map()
  let edge = users.get(scope)
  if (!edge) {
    users.set(scope, edge = [s, scope.v, k])
    scope.e.push(edge)
    active++
    return
  }
  if (edge[1] !== scope.v) { edge[1] = scope.v; edge.length = 2 }
  if (edge[edge.length - 1] !== k) edge.push(k)
}
export function notify(s, k) {
  if (!s?.u) return
  if (s.e) s.v = 0
  else if (k == null) { s.r = null; s.v = ++time }
  else (s.r ??= Object.create(null))[k] = ++time
  for (const [job, edge] of s.u) if (job !== scope && edge.includes(k, 2)) {
    if (job.fn) jobs.add(job)
    else if (job.v) notify(job)
  }
  if (jobs.size) emit()
}
// 0 prunes stale edges. -1 and +1 suspend and wake a cached getter's dependencies.
function wire(job, mode) {
  let n = 0
  for (const edge of job.e) {
    if (!mode && edge[1] === job.v) job.e[n++] = edge
    else {
      const s = edge[0], users = s.u
      if (mode > 0) users.set(job, edge)
      else {
        users.delete(job)
        if (!users.size && s.m?.delete(s.k) && !s.m.size) s.m.f()
      }
      active += mode || -1
      if (s.e && users.size === +(mode > 0)) wire(s, mode || -1)
    }
  }
  if (!mode) job.e.length = n
}
function execute(job) {
  // An effect uses r for the ref flag, a getter uses d for its cached value.
  const prior = job.v || job.e.length
  jobs.delete(job)
  clear(job)
  job.v = job.r ? 0 : time
  const value = isolate(job.fn || job, job)
  if (prior) wire(job, 0)
  if (!job.fn) return value
  if (dynamic(value)) (job.c ??= new Set()).add(value)
}
function stale(job) {
  return !job.v || job.v !== time && !job.u?.size &&
    job.e.some(e => e[0].v > job.v || e[0].e && stale(e[0]) ||
      e.some((k, i) => i > 1 && e[0].r?.[k] > job.v))
}
function memo(job) {
  const cold = !job.u?.size
  if (stale(job)) {
    if (cold) job.e = []
    try { job.d = execute(job) }
    catch (e) { job.v = 0; throw e }
    finally { if (cold && (!scope?.v || !job.v)) wire(job, -1) }
  } else if (cold && scope?.v) wire(job, 1)
  track(job)
  return job.d
}

// A ref runs after insertion without tracking reads. A boundary owns its fallback.
export function effect(fn, mode) {
  const parent = scope?.f, job = { fn, e: [], f: parent, r: mode === 1 }
  const stop = own(() => {
    wire(job, -1); job.e = []
    jobs.delete(job); clear(job)
  })
  if (job.r) {
    jobs.add(job); emit()
  } else if (mode) {
    job.f = error => {
      job.f = parent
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
    // m and k point back to the selector map and key. f stops its shared watcher.
    if (!ids.size) ids.f = isolate(() => effect(() => {
      const next = read()
      if (value !== next) {
        notify(ids.get(value))
        notify(ids.get(value = next))
      }
    }))
    if (!ids.has(id)) ids.set(id, { m: ids, k: id })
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
const dict = Object.create(null)
const sources = new WeakMap()
// Canonical array indices omit 2^32-1 (the only uint32 whose bitwise complement is zero).
const array = Array.prototype, index = k => typeof k === 'string' && String(k >>> 0) === k && ~k
const object = x => typeof x === 'object' && x
export const raw = x => sources.get(x)?.x ?? x
const plain = [null, Object.prototype, array]
const freeze = Object.freeze, desc = Object.getOwnPropertyDescriptor
let serial = 0
export function createTrace(origin) {
  // A stack entry stores its trace record in b. Each reversible op carries a patch factory p and owner o.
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
    get nextRedo() { track(past); return future.at(-1)?.b },
    get entries() { track(past); return freeze(past.map(a => a.b)) }
  })
  function forget(owner) {
    for (const stack of [past, future])
      for (let i = stack.length; i--;)
        if (stack[i].some(op => op.o === owner)) {
          stack.splice(i, 1); notify(past)
        }
  }
  function publish(type, label, ops, back) {
    const record = freeze({ type, origin, id: ++serial, label, timestamp: Date.now(), patches: freeze(ops.map(op => op.p(back))) })
    if (listeners.size) emit(record)
    return record
  }

  function tx(label, fn) {
    const outer = batch, ops = batch ??= [], start = ops.length
    try {
      const result = fn()
      if (result?.then) throw TypeError()
      if (!outer && ops.length) {
        ops.b = publish('tx', label, ops)
        if (past.push(ops) > limit) past.shift()
        future.length = 0; notify(past)
      }
      return result
    } catch (error) {
      const failed = ops.splice(start)
      failed.toReversed().forEach(op => op(1))
      publish('rollback', label, failed)
      throw error
    } finally { batch = outer }
  }
  function move(src, dst, back) {
    if (!src.length || batch) return false
    const entry = src.pop(), ops = back ? entry.toReversed() : entry
    ops.forEach(op => op(back))
    dst.push(entry); notify(past)
    publish(back ? 'undo' : 'redo', entry.b.label, ops, back)
    return true
  }
  const undo = () => move(past, future, 1)
  const redo = () => move(future, past, 0)

  // The same cycle-safe walk can also index paths after a move through another store.
  function snapshot(x, seen, path) {
    if (!object(x)) return dynamic(x) ? x.name : x
    x = raw(x)
    if (!plain.includes(Object.getPrototypeOf(x))) {
      if (path != null) return
      try { return structuredClone(x) } catch { return String(x) }
    }
    seen ??= new Map()
    if (seen.has(x)) return seen.get(x)
    const copy = path ?? (Array.isArray(x) ? Array(x.length) : {})
    seen.set(x, copy)
    for (const k of Object.keys(x)) if (!desc(x, k).get) {
      if (path != null) snapshot(x[k], seen, path + '.' + k)
      else copy[k] = snapshot(x[k], seen)
    }
    return freeze(copy)
  }
  const getStores = () => snapshot(Object.fromEntries(stores))

  function store(initial, name = 'store' + ++serial) {
    const cache = new WeakMap()
    // Share dependencies by raw identity, but never a bound getter or a store's path.
    // a is this store’s proxy, s is the shared source, m holds the bound methods.
    class Node {
      get(obj, k) {
        const s = this.s, getter = k in obj && (s.f[k] ??= desc(obj, k)?.get || 0)
        if (getter) return memo((this.m ??= Object.create(dict))[k] ??= () => {
          track(s, k)
          return Reflect.get(obj, k, this.a)
        })
        track(s, k)
        const v = obj[k]
        if (v === array.indexOf || v === array.includes || v === array.lastIndexOf)
          return (this.m ??= Object.create(dict))[k] ??= function (x, ...args) {
            return v.call(this, wrap(x), ...args)
          }
        return wrap(v, this, k)
      }
      set(o, k, v) { return change(this, o, k, raw(v), true) }
      deleteProperty(o, k) { return change(this, o, k, undefined, false) }
      has(o, k) { track(this.s, k); return k in o }
      ownKeys(o) { track(this.s); return Reflect.ownKeys(o) }
    }
    function wrap(x, parent, k) {
      if (!object(x)) return x
      x = raw(x)
      let node = cache.get(x)
      if (!node) {
        if (!plain.includes(Object.getPrototypeOf(x))) return x
        node = new Node()
        node.s = sources.get(x) || { x, f: Object.create(dict) }
        sources.set(x, node.s)
        sources.set(node.a = new Proxy(x, node), node.s)
        cache.set(x, node)
      }
      if (parent) {
        for (let p = parent; p; p = p.p) if (p === node) return node.a
        node.p = parent; node.k = k
      }
      return node.a
    }

    function change(node, obj, k, v, exists) {
      const old = raw(obj[k]), prop = desc(obj, k), had = !!prop
      if (Array.isArray(obj) && exists) {
        if (k === 'length') {
          v = +v
          if (v < old && v === v >>> 0) for (const i of old - v === 1 ? [String(v)] : Object.keys(obj))
            if (index(i) && i >= v) delete node.a[i]
        } else if (index(k) && +k >= obj.length) node.a.length = +k + 1
      }
      if (had === exists && Object.is(old, v)) return true
      function apply(back) {
        const val = back ? old : v
        if (back ? had : exists) {
          if (back && !exists) Object.defineProperty(obj, k, prop)
          else obj[k] = val
        } else delete obj[k]
        notify(node.s, k)
        if (had !== exists) {
          delete node.s.f[k]
          notify(node.s)
        }
      }
      apply()
      if (batch || listeners.size) {
        // A retained proxy can outlive a move in another store. Only reindex a broken chain.
        let path = '.' + String(k)
        for (let p = node; p.p; p = p.p) {
          if (raw(p.p.s.x[p.k]) !== p.s.x) {
            const paths = new Map()
            snapshot(initial, paths, '')
            path = (paths.get(obj) ?? '.?') + '.' + String(k)
            break
          }
          path = '.' + String(p.k) + path
        }
        path = name + path
        const a = snapshot(old), b = snapshot(v)
        apply.p = back => freeze({ path, oldVal: back ? b : a, newVal: back ? a : b })
        apply.o = cache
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
    return wrap(initial)
  }
  return { store, history, undo, redo, tx, getStores }
}
export const { store, history, undo, redo, tx, getStores } = createTrace()

// The HTML and SVG variants of a literal use its cooked and raw arrays as cache keys.
const cache = new WeakMap(), view = Symbol()
const dynamic = x => typeof x === 'function'
export function each(list, key, render) {
  return { [view](end, start) {
    // A generation stamp g lets permutations reuse d (the data) without scanning removed rows.
    const rows = new Map()
    own(() => rows.forEach(clear))
    effect(() => {
      const length = rows.size, order = []
      const turn = ++time
      for (const data of list()) {
        const id = key(data, order.length)
        let row = rows.get(id)
        if (!row) rows.set(id, row = {})
        if (row.g === turn) throw Error(id)
        row.g = turn
        if (!row.a || row.d !== data) {
          clear(row); row.d = data
          const frag = isolate(() => {
            const item = render(data)
            if (item.nodeType === 1) {
              row.t = row.n = null
              return item
            }
            return build(item, end, row)
          }, row)
          if (frag) {
            shift(row)
            row.a = frag.nodeType === 1 ? frag : frag.firstChild
            row.b = frag.nodeType === 1 ? frag : frag.lastChild
            row.i = -1
          }
        }
        order.push(row)
      }
      if (rows.size > order.length) {
        if (!order.length) {
          // Remove the interior in one operation while both anchors stay attached.
          const range = new Range()
          range.setStartAfter(start)
          range.setEndBefore(end)
          range.deleteContents()
          rows.forEach(clear); rows.clear()
        } else for (const [id, row] of rows) if (row.g !== turn) {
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
  let dom = t.content
  if (svg) dom.replaceChildren(...dom.firstChild.childNodes)
  if (dom.childNodes.length === 1 && dom.firstElementChild) dom = dom.firstChild
  else dom.prepend(new Text())
  sites.dom = dom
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
export function html(parts, ...values) { return { [view]: parts, v: values } }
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

function build({ [view]: parts, v: values }, end, row = {}) {
  const host = end.parentNode
  const svg = host.ownerSVGElement !== undefined && host.tagName !== 'foreignObject'
  const token = svg ? parts.raw : parts
  const plan = cache.get(token) || compile(parts, svg, token)
  let frag, live
  if (plan !== row.t) {
    row.t = plan
    frag = plan.dom.cloneNode(true)
    row.n = plan.map(site => {
      let n = frag
      for (const step of site[0]) n = step === '0' ? n.firstChild : n.nextSibling
      return n
    })
  }
  for (let j = 0; j < plan.length; j++) {
    const [, key, bits] = plan[j], el = row.n[j], value = blend(bits, values, 1)
    if (!key) show(el, value)
    else if (key[0] === '@') {
      el.addEventListener(key.slice(1), value)
      own(() => el.removeEventListener(key.slice(1), value))
    } else if (key === 'ref') effect(() => value(el), 1)
    else if (dynamic(value)) (live ??= Array(plan.length))[j] = view
    else write(el, key, value)
  }
  // Compare the model's last value, not a control the user just edited before its change event.
  if (live) effect(() => {
    for (const j in live) {
      const [, key, bits] = plan[j], value = blend(bits, values)
      if (live[j] !== value) write(row.n[j], key, live[j] = value)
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
  own(() => shift({ a: start, b: end.previousSibling }))
  if (dynamic(plan)) plan(end, start)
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
  return () => {
    // A root owns its container. Detach it in one operation before unwiring children.
    if (end.parentNode) container.replaceChildren()
    stop()
  }
}

// Only the unmatched middle needs the longest increasing subsequence of old positions.
function reorder(length, rows, before) {
  let lo = 0, hi = rows.length - 1
  while (rows[lo]?.i === lo) lo++
  while (hi >= lo && length && rows[hi].i === --length) before = rows[hi--].a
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
    before = rows[i].a
  }
  for (let i = lo; i < rows.length; i++) rows[i].i = i
}
// Row fields: a/b delimit the live nodes; i is the previous position, n/t the sites and plan.
function shift({ a: start, b: last }, before) {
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
