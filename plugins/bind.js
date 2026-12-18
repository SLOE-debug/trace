import { effect, raw, tx } from '../trace.js'

const drafts = new WeakSet()
export const isEditing = element => drafts.has(element)

// Only write real changes. A remote edit can happen while a mirror has focus.
function text(el, key, next) {
  const prev = el[key]
  if (prev === next) return
  const doc = el.ownerDocument, active = doc.activeElement === el
  let restore
  if (active && el.selectionStart != null) {
    const { selectionStart, selectionEnd, selectionDirection } = el
    restore = () => el.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
  } else if (active && key === 'textContent') {
    const selection = doc.getSelection()
    if (selection.anchorNode && el.contains(selection.anchorNode) && el.contains(selection.focusNode)) {
      const offset = (node, index) => {
        const range = doc.createRange()
        range.selectNodeContents(el)
        range.setEnd(node, index)
        return Math.min(next.length, range.toString().length)
      }
      const a = offset(selection.anchorNode, selection.anchorOffset)
      const b = offset(selection.focusNode, selection.focusOffset)
      restore = () => selection.setBaseAndExtent(el.firstChild || el, a, el.firstChild || el, b)
    }
  }
  el[key] = next
  restore?.()
}

// Pass the returned callback to ref. A function target follows a replaceable model.
export function bind(target, key, options = {}) {
  const get = typeof target === 'function' ? target : () => target
  const { by, trim, lazy, debounce, transaction = tx } = options
  return el => {
    const type = el.type, select = el.tagName === 'SELECT'
    const check = type === 'checkbox', radio = type === 'radio'
    const editable = el.isContentEditable || el.hasAttribute('contenteditable')
    const prop = editable ? 'textContent' : 'value'
    const number = options.number ?? (type === 'number' || type === 'range')
    const discrete = select || check || radio
    const events = new AbortController()
    const on = (name, fn) => el.addEventListener(name, fn, { signal: events.signal })
    let model, last, composing, timer, observer

    function read(node) {
      if (discrete && 'item' in node) return node.item
      const value = trim ? node[prop].trim() : node[prop]
      return number ? value.trim() && Number.isFinite(+value) ? +value : null : value
    }
    const equal = (a, b) => by && a != null && b != null ? Object.is(by(a), by(b)) : Object.is(raw(a), raw(b))
    function cancel() {
      if (timer) clearTimeout(timer)
      timer = 0
      drafts.delete(el)
    }
    function paint() {
      const next = get(), value = next[key]
      if (next !== model) composing = false
      if (!composing && drafts.has(el) && (next !== model || !Object.is(last, value))) cancel()
      model = next
      last = value
      if (drafts.has(el)) return
      if (!discrete) return text(el, prop, String(value ?? ''))
      const multi = Array.isArray(value)
      const chosen = item => multi ? value.some(v => equal(v, item)) : equal(value, item)
      if (select) {
        // A model update and an option reorder can arrive in the same microtask.
        observer?.takeRecords()
        const many = el.multiple, current = el.selectedIndex
        let index = -1
        for (let i = 0; i < el.length; i++) {
          const option = el[i]
          const match = chosen(read(option))
          if (many) {
            if (option.selected !== match) option.selected = match
          } else if (match) {
            index = i
            break
          }
        }
        if (!many && current !== index) el.selectedIndex = index
      } else {
        const checked = check && !multi ? !!value : chosen(read(el))
        if (el.checked !== checked) el.checked = checked
      }
    }

    function commit() {
      cancel()
      if (model !== get() || !discrete && !Object.is(model[key], last) && !composing) return paint()
      const write = () => {
        const value = model[key]
        if (check && Array.isArray(value)) {
          const item = read(el), i = value.findIndex(v => equal(v, item))
          if (el.checked && i < 0) value.push(item)
          if (!el.checked && i >= 0) value.splice(i, 1)
        } else if (select && el.multiple) {
          const items = Array.from(el.selectedOptions, read)
          value.splice(0, value.length, ...items)
        } else if (check) model[key] = el.checked
        else if (select) model[key] = el.selectedIndex < 0 ? null : read(el.selectedOptions[0])
        else if (!radio || el.checked) model[key] = read(el)
      }
      try {
        if (options.tx) transaction(options.tx, write)
        else write()
      } catch (error) {
        paint()
        throw error
      }
      // A second input can arrive synchronously, before the model effect runs.
      if (trim || number) paint()
      else last = model[key]
    }

    function input(event) {
      if (composing || event.isComposing || lazy || debounce) {
        drafts.add(el)
        if (timer) clearTimeout(timer)
        if (composing || event.isComposing || lazy) return
        timer = setTimeout(commit, debounce)
      } else commit()
    }
    function finish() {
      if (!composing && drafts.has(el)) commit()
    }

    const stop = effect(paint)
    if (discrete) on('change', commit)
    else {
      on('input', input)
      on('change', finish)
      on('blur', finish)
      on('compositionstart', () => { cancel(); drafts.add(el); composing = true })
      on('compositionend', event => {
        if (composing) { composing = false; input(event) }
      })
    }
    if (select) {
      observer = new MutationObserver(paint)
      observer.observe(el, { childList: true, subtree: true, characterData: true, attributeFilter: ['value', 'selected'] })
    }
    return () => {
      cancel()
      stop()
      events.abort()
      observer?.disconnect()
    }
  }
}
