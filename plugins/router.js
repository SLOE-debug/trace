import { effect, store } from '../trace.js'

function read() {
  const query = Object.create(null)
  for (const [key, value] of new URLSearchParams(location.search)) {
    if (key in query) query[key] = [].concat(query[key], value)
    else query[key] = value
  }
  return { path: location.pathname, query, hash: location.hash }
}

function href(route) {
  const url = new URL(location.href)
  url.pathname = route.path
  url.hash = route.hash
  url.search = ''
  for (const [key, value] of Object.entries(route.query)) {
    for (const item of [].concat(value)) if (item != null) url.searchParams.append(key, item)
  }
  return url.href
}

export function router({ replace = false, name } = {}) {
  let route
  const dispose = effect(() => {
    const initial = read()
    let last = href(initial)
    route = store(initial, name)
    // Normalize without rewriting the initial URL or creating a new entry on Back.
    function restore() {
      const next = read()
      last = href(next)
      Object.assign(route, next)
    }
    effect(() => {
      const next = href(route)
      if (next === last) return
      history[replace ? 'replaceState' : 'pushState'](history.state, '', next)
      last = next
    })
    window.addEventListener('popstate', restore)
    window.addEventListener('hashchange', restore)
    return () => {
      window.removeEventListener('popstate', restore)
      window.removeEventListener('hashchange', restore)
    }
  })
  return { route, dispose }
}
