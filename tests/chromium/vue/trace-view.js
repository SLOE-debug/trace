import { html, each, selector } from '../trace.js'
import { bind } from '../plugins/bind.js'
import { application } from './trace-app.js'
export { flush, verifyIdle } from './trace-app.js'

const key = item => item.id

function list(s) {
  const selected = selector(() => s.current)
  return each(() => s.rows, key, r => {
    const id = r.id
    return html`<div data-id=${id} ?data-current=${() => selected(id)}><span>${id}</span><span>${() => r.title}</span><span>${r.owner}</span><span>${r.hours}</span></div>`
  })
}
// Independent of the row key, the visible ticket number can change in place.
function four(s) {
  const selected = selector(() => s.current)
  return each(() => s.rows, key, r => {
    const id = r.id
    return html`<div data-id=${id} ?data-current=${() => selected(id)}><span>${() => r.code}</span><span>${() => r.title}</span><span>${() => r.owner}</span><span>${() => r.hours}</span></div>`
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

export const create = application({ list, four, cards, form })
