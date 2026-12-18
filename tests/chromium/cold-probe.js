const host = document.querySelector('main')
const audit = { violations: [], clones: 0, attributeScans: 0, indexDescriptors: 0, walkers: 0 }
addEventListener('securitypolicyviolation', event => audit.violations.push(event.violatedDirective))
const list = Array.from({ length: 10000 }, (_, id) => ({ id, title: '工单' + id, owner: '周晴', hours: id % 8 }))
const desc = Object.getOwnPropertyDescriptor, attrs = desc(Element.prototype, 'attributes')
// Install before module evaluation so cached intrinsics are observable too.
let measuring = false
let warmed = false
audit.warmDescriptors = 0
const NativeSet = window.Set
audit.textSets = 0
audit.refreshSets = 0
let sets = 0
window.Set = class extends NativeSet {
  constructor(...args) {
    super(...args)
    if (measuring) sets++
  }
}
Object.getOwnPropertyDescriptor = function (o, k) {
  if (measuring && o === list && typeof k !== 'symbol' && /^\d+$/.test(k)) audit.indexDescriptors++
  if (warmed && o === list[9999]) audit.warmDescriptors++
  return desc(o, k)
}
const { each, html, mount, raw, store, subscriptions } = await import('../trace.js')
let s
const row = r => html`<div class="row ${() => r.title}"><b>${() => r.title}</b><i>${() => r.owner}</i><span>${() => r.hours}</span></div>`
const stop = mount(host, () => {
  s = store({ list: [{ title: '预热', owner: '林遥', hours: 1 }] })
  return each(() => s.list, r => raw(r).id, row)
})
s.list = []
await Promise.resolve()

const observer = new MutationObserver(() => {})
observer.observe(host, { childList: true })
const clone = Node.prototype.cloneNode, walk = Document.prototype.createTreeWalker
try {
  // Hook browser APIs only in this short lived test document. Never time these calls.
  Node.prototype.cloneNode = function (...args) { audit.clones++; return clone.apply(this, args) }
  Document.prototype.createTreeWalker = function (...args) { audit.walkers++; return walk.apply(this, args) }
  Object.defineProperty(Element.prototype, 'attributes', {
    ...attrs, get() { audit.attributeScans++; return attrs.get.call(this) }
  })
  measuring = true
  s.list = list
  await Promise.resolve()
  audit.textSets = sets
  const last = s.list[9999]
  warmed = true
  for (let i = 0; i < 10000; i++) {
    void last.title
    void last.owner
    void last.hours
  }
  warmed = false
  for (let i = 0; i < list.length; i++) if (raw(s.list[i]) !== list[i]) throw Error('下标读取不一致')
} finally {
  measuring = false
  Node.prototype.cloneNode = clone
  Document.prototype.createTreeWalker = walk
  Object.defineProperty(Element.prototype, 'attributes', attrs)
  Object.getOwnPropertyDescriptor = desc
}
audit.batches = observer.takeRecords().length
observer.disconnect()
audit.rows = host.childElementCount
audit.cells = host.querySelectorAll('div > *').length
audit.subscriptions = subscriptions()
const old = host.children[9999]
observer.observe(host, { subtree: true, characterData: true, childList: true, attributes: true })
try {
  measuring = true
  sets = 0
  s.list[9999].hours = 42
  await Promise.resolve()
  audit.refreshSets = sets
} finally {
  measuring = false
  window.Set = NativeSet
}
audit.changed = observer.takeRecords().length
observer.disconnect()
if (old.lastElementChild.textContent !== '42') throw Error('最后一行更新失败')
s.list[9999] = { id: 9999, title: '替换', owner: '陈默', hours: 17 }
await Promise.resolve()
if (old !== host.children[9999] || old.textContent !== '替换陈默17' || old.className !== 'row 替换') throw Error('同键换引用失败')
stop()
audit.after = subscriptions()
await new Promise(requestAnimationFrame)
async function replacement() {
  let data
  const stop = mount(host, () => {
    data = store({ rows: [{ id: 1, name: '旧模板' }] })
    return each(() => data.rows, row => row.id, row =>
      row.element ? document.createElement('i') : html`<b>${() => row.name}</b>`)
  })
  const first = new WeakRef(host.firstElementChild)
  data.rows[0] = { id: 1, element: true }
  await Promise.resolve()
  if (!host.querySelector('i')) throw Error('未切换到原生行')
  return { first, stop }
}

window.replacement = await replacement()
window.audit = audit
