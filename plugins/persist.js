import { effect, isolate, own } from '../trace.js'

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('trace', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('states')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

// Wait for the transaction to commit before notifying other pages.
function access(db, key, value) {
  if (!db) return value == null ? localStorage.getItem(key) : localStorage.setItem(key, value)
  return new Promise((resolve, reject) => {
    const tx = db.transaction('states', value == null ? 'readonly' : 'readwrite')
    const store = tx.objectStore('states')
    const op = value == null ? store.get(key) : store.put(value, key)
    tx.oncomplete = () => resolve(op.result)
    tx.onabort = () => reject(tx.error)
  })
}

export function persist(state, key, { indexed = false, fields, onError = reportError } = {}) {
  const writable = k => k !== '__proto__' && !Object.getOwnPropertyDescriptor(state, k)?.get
  const keys = () => (fields ?? Object.keys(state)).filter(writable)
  const encode = () => JSON.stringify(Object.fromEntries(keys().map(k => [k, state[k]])))
  let last = isolate(encode), failed, revision = 0, closed = false, queue = Promise.resolve()
  const channel = indexed && new BroadcastChannel('trace:' + key)
  const database = indexed ? open() : null

  function enqueue(work) {
    queue = queue.then(async () => work(await database)).catch(onError)
    return queue
  }

  // Messages only invalidate the copy. Always read the latest committed document.
  async function save(db, text) {
    try {
      await access(db, key, text)
      if (channel) channel.postMessage(0)
    } catch (e) {
      failed = text
      throw e
    }
  }

  function pull(initial) {
    const start = revision
    return enqueue(async db => {
      const text = await access(db, key)
      if (closed || text === last || start !== revision || last !== encode()) return
      if (text == null) return initial === true && save(db, last)
      const next = JSON.parse(text)
      if (!next || typeof next !== 'object' || Array.isArray(next)) throw TypeError(key)
      for (const k of keys()) if (!Object.hasOwn(next, k)) delete state[k]
      for (const k of fields ?? Object.keys(next))
        if (Object.hasOwn(next, k) && writable(k)) state[k] = next[k]
      last = encode()
    })
  }

  function push() {
    const text = encode()
    if (text === last && text !== failed) return
    failed = null
    last = text
    revision++
    enqueue(db => save(db, text))
  }

  const storage = e => { if (e.key === key) pull() }
  if (channel) channel.onmessage = pull
  else window.addEventListener('storage', storage)
  const ready = pull(true)
  const stop = effect(push)
  function flush() {
    if (!closed) isolate(push)
    return queue
  }
  const dispose = own(() => {
    if (closed) return
    stop()
    flush()
    closed = true
    if (channel) {
      channel.onmessage = null
      queue = queue.finally(() => channel.close())
      database.then(db => queue.then(() => db.close()), () => {})
    } else window.removeEventListener('storage', storage)
  })
  return { ready, flush, dispose }
}
