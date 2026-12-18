import { mount, store, subscriptions } from '../trace.js'

export const flush = () => Promise.resolve()
export const application = views => (el, kind, data) => {
  let s, writer
  const stop = mount(el, () => {
    s = store(data)
    if (data.person) writer = store({ person: data.person })
    return views[kind](s)
  })
  return { s, writer, stop }
}
export function verifyIdle() {
  if (subscriptions()) throw Error('卸载后残留订阅')
}
