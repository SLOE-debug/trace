// A plain textarea keeps native input methods, selection and screen reader support.
function indent(field, outdent) {
  const { selectionStart: a, selectionEnd: b, value } = field
  if (a === b && !outdent) {
    field.setRangeText('  ', a, b, 'end')
    return
  }
  const start = value.lastIndexOf('\n', a - 1) + 1
  const end = b > a && value[b - 1] === '\n' ? b - 1 : b
  const after = value.indexOf('\n', end)
  const stop = after === -1 ? value.length : after
  const rows = value.slice(start, stop).split('\n')
  const moved = rows.map(line => outdent ? line.replace(/^(?: {1,2}|\t)/, '') : '  ' + line)
  const next = moved.join('\n')
  field.setRangeText(next, start, stop)
  field.setSelectionRange(Math.max(start, a + moved[0].length - rows[0].length),
    Math.max(start, b + next.length - (stop - start)))
}

export function editor(field, gutter, caret, schedule, run) {
  let escape = false
  let count = 0
  function updateCaret() {
    const before = field.value.slice(0, field.selectionStart)
    caret.textContent = `行 ${before.split('\n').length}，列 ${before.length - before.lastIndexOf('\n')}`
  }
  function refresh() {
    const total = field.value.split('\n').length
    if (total !== count) {
      count = total
      gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n')
    }
    gutter.scrollTop = field.scrollTop
    updateCaret()
  }
  field.addEventListener('scroll', () => { gutter.scrollTop = field.scrollTop })
  field.addEventListener('selectionchange', updateCaret)
  field.addEventListener('input', e => {
    refresh()
    if (!e.isComposing) schedule()
  })
  field.addEventListener('compositionend', schedule)
  field.addEventListener('keydown', e => {
    if (e.isComposing) return
    const leave = escape
    escape = e.key === 'Escape'
    if (e.key === 'Tab' && !leave && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      indent(field, e.shiftKey)
      refresh()
      schedule()
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      run()
    }
  })
  return text => {
    field.value = text
    field.setSelectionRange(0, 0)
    field.scrollTo(0, 0)
    refresh()
  }
}
