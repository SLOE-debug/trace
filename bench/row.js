import { effect, raw } from '../trace.js'

// Same four fixed columns in the live benchmark and the optional direct DOM comparison.
// Only title and selection change in this workload. All text goes through textContent.
export const fixedId = item => raw(item).id

export function nativeRow(selected, table = false) {
  const template = document.createElement(table ? 'tr' : 'div')
  if (table) template.setAttribute('role', 'row')
  for (let i = 0; i < 4; i++) {
    const cell = document.createElement(table ? 'td' : 'span')
    if (table) cell.setAttribute('role', 'cell')
    template.append(cell)
  }
  return item => {
    const { id, owner, hours } = raw(item), row = template.cloneNode(true)
    row.setAttribute('data-id', id)
    row.firstChild.textContent = id
    const title = row.firstChild.nextSibling
    title.nextSibling.textContent = owner
    row.lastChild.textContent = hours
    let prior
    effect(() => {
      const text = item.title
      if (text !== prior) title.textContent = prior = text
      row.toggleAttribute('data-current', selected(id))
    })
    return row
  }
}
