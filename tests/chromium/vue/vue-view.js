import { createApp, reactive, nextTick } from 'vue'
import { render as list } from './list.js'
import { render as four } from './four.js'
import { render as cards } from './cards.js'
import { render as form } from './form.js'

const views = { list, four, cards, form }
const pin = location.search === '?pinia' && await import('pinia')
export const flush = nextTick
export function create(el, kind, data) {
  const pinia = pin && pin.createPinia()
  function state(key, initial) {
    return pin ? pin.defineStore(key, { state: () => initial })(pinia) : reactive(initial)
  }
  const s = state('board', data)
  const writer = data.person && state('team', { person: data.person })
  const app = createApp({ setup: () => ({ s }), render: views[kind] })
  if (pin) app.use(pinia)
  app.mount(el)
  return { s, writer, stop() {
    app.unmount()
    if (pin) pin.disposePinia(pinia)
  } }
}
export function verifyIdle() {}
