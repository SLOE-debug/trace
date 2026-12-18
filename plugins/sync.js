import { createTrace, effect, isolate, own, raw } from '../trace.js'

// Per target and field, keep one confirmed value followed by outstanding requests.
const pending = new WeakMap()
const monitors = createTrace()

function observe(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  for (const key of Object.keys(value)) observe(value[key], seen)
}

function paint(target, key, map, chain) {
  chain.stop?.()
  const head = chain.at(-1)
  if (head.missing) delete target[key]
  else target[key] = head.value
  if (chain.length === 1) return map.delete(key)

  // A getter becomes dirty synchronously, even before the effect microtask.
  // Its token distinguishes a local A → B → A edit from an untouched field.
  let armed = false
  chain.stop = effect(() => {
    if (armed) {
      map.delete(key)
      chain.stop()
      return
    }
    const monitor = monitors.store({
      get token() {
        const value = target[key]
        if (value && typeof value === 'object') observe(value)
        return { value }
      }
    }, 'pending')
    const token = monitor.token
    chain.stale = () => monitor.token !== token || !Object.is(token.value, target[key])
    armed = true
  })
}

export async function sync(target, patch, send, { signal } = {}) {
  signal?.throwIfAborted()
  // A shared record can be represented by different proxies in different stores.
  const id = raw(target)
  let map = pending.get(id)
  if (!map) pending.set(id, map = new Map())
  const controller = new AbortController(), fields = []
  const cancel = Promise.withResolvers()
  let done = false

  function settle(ok, response) {
    if (done) return
    done = true
    isolate(() => {
      for (const [key, chain, op] of fields) {
        const i = chain.indexOf(op)
        if (i < 1 || map.get(key) !== chain) continue
        if (chain.stale?.()) {
          chain.stop?.()
          map.delete(key)
          continue
        }
        if (ok) {
          if (response && Object.hasOwn(response, key)) op.value = response[key]
          chain.splice(0, i)
        } else chain.splice(i, 1)
        paint(target, key, map, chain)
      }
    })
  }

  const release = own(() => {
    if (done) return
    settle(false)
    controller.abort()
    cancel.reject(controller.signal.reason)
  })

  signal?.addEventListener('abort', release, { once: true })
  try {
    const request = isolate(() => {
      for (const [key, value] of Object.entries(patch)) {
        if (key === '__proto__' || Object.getOwnPropertyDescriptor(target, key)?.get) throw TypeError(key)
        let chain = map.get(key)
        if (!chain || chain.stale()) {
          chain?.stop()
          chain = [{ value: target[key], missing: !Object.hasOwn(target, key) }]
          map.set(key, chain)
        }
        const op = { value }
        chain.push(op)
        fields.push([key, chain, op])
        paint(target, key, map, chain)
      }
      return send(patch, controller.signal)
    })
    const result = await Promise.race([cancel.promise, request])
    controller.signal.throwIfAborted()
    settle(true, result)
    return result
  } finally {
    signal?.removeEventListener('abort', release)
    settle(false)
    release()
  }
}
