import { html, mount, each, store, selector, subscriptions } from '../trace.js'
import { bind } from '../plugins/bind.js'
import { fixedId, nativeRow } from '../bench/row.js'
const key = item => item.id

function list(s) {
  const selected = selector(() => s.current)
  if (location.search === '?native') return each(() => s.rows, fixedId, nativeRow(selected))
  return each(() => s.rows, key, r => {
    const id = r.id
    return html`<div data-id=${id} ?data-current=${() => selected(id)}><span>${id}</span><span .textContent=${() => r.title}></span><span>${r.owner}</span><span>${r.hours}</span></div>`
  })
}
function cards(s) {
  return each(() => s.rows, key, c => html`<div data-id=${c.id}><span>${() => c.owner.name}</span>${each(() => c.tasks, key, t =>
    html`<span data-task=${t.id}>${() => t.title + ' ' + t.owner.name}</span>`)}</div>`)
}
function form(s) {
  return each(() => s.copies, i => i, i => html`<div data-id=${i}><input type="text" ref=${bind(s.card, 'title')}><input type="checkbox" value="A" ref=${bind(s.card, 'tags')}><input type="checkbox" value="B" ref=${bind(s.card, 'tags')}><select ref=${bind(s.card, 'owner')}>${each(() => s.people, key,
    p => html`<option value=${p.id}>${() => p.name}</option>`)}</select></div>`)
}
const views = { list, cards, form }
export const flush = () => Promise.resolve()
export function create(el, kind, data) {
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
