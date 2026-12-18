import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The main comparison always uses the published source verbatim. Only the two
// separately labelled property controls change the first (single-title) template.
export const view = readFileSync(new URL('trace-view.js', import.meta.url), 'utf8')
const title = '<span>${() => r.title}</span>'
const direct = '<span .textContent=${() => r.title}></span>'
assert.doesNotMatch(view, /\.textContent|nativeRow|location\.search|fixedId/)
const list = view.slice(view.indexOf('function list('), view.indexOf('function four('))
const four = view.slice(view.indexOf('function four('), view.indexOf('function cards('))
assert.ok(list.includes(title))
for (const field of ['code', 'title', 'owner', 'hours'])
  assert.ok(four.includes('<span>${() => r.' + field + '}</span>'), '缺少动态文本 ' + field)
export const property = view.replace(title, direct)
assert.ok(property.includes(four) && property.replace(direct, title) === view)
export const isProperty = key => key === 'property' || key === 'previousProperty'
