// One controller per fixed-height tbody. Both modes keep the same keyed reconciliation.
export function viewport({ virtual = false, height = 48, overscan = 5, onSize }, invalidate) {
  if (!(height > 0 && Number.isFinite(height) && Number.isInteger(overscan) && overscan >= 0))
    throw RangeError('行高必须为正数，缓冲行数必须是非负整数')

  let body, port, table, observer, previous = new Set()
  let first = 0, end = 0, total = 0, capacity = 25, top = 0

  function bounds() {
    const start = Math.floor(top / height) - overscan
    first = Math.max(0, Math.min(start, total - capacity))
    end = Math.min(total, first + capacity)
  }

  function paint() {
    if (!body) return
    const active = new Set(), rows = body.children
    for (let i = first; i < end; i++) {
      const row = rows[virtual ? i - first : i]
      active.add(row)
      if (!virtual && !previous.delete(row)) row.setAttribute('data-live', '')
      if (row.getAttribute('aria-rowindex') !== String(i + 2)) row.setAttribute('aria-rowindex', i + 2)
    }
    if (!virtual) for (const row of previous) {
      row.removeAttribute('data-live')
      row.removeAttribute('aria-rowindex')
    }
    if (virtual && previous.size !== active.size) onSize?.(active.size)
    previous = active
    body.style.paddingBlock = first * height + 'px ' + (total - end) * height + 'px'
    if (table.ariaRowCount !== String(total + 1)) table.ariaRowCount = total + 1
  }

  function update() {
    const a = first, b = end
    bounds()
    if (a === first && b === end) return
    if (virtual) invalidate()
    else paint()
  }

  function scroll() {
    top = port.scrollTop
    update()
  }

  function resize() {
    const pixels = Math.max(0, port.clientHeight - table.tHead.offsetHeight)
    capacity = Math.ceil(pixels / height) + 1 + 2 * overscan
    scroll()
  }

  function dispose() {
    if (!body) return
    observer.disconnect()
    port.removeEventListener('scroll', scroll)
    body.style.removeProperty('padding-block')
    body.removeAttribute('data-window')
    table.removeAttribute('aria-rowcount')
    previous.clear()
    body = port = table = observer = null
  }

  return {
    dispose,
    project(items) {
      total = items.length
      bounds()
      // Reconcile first, then expose the correct rows before the browser starts layout.
      if (body) queueMicrotask(paint)
      return virtual ? items.slice(first, end) : items
    },
    attach(tbody) {
      body = tbody
      table = body.parentElement
      port = table.parentElement
      body.dataset.window = virtual ? 'virtual' : 'full'
      paint()
      port.addEventListener('scroll', scroll, { passive: true })
      observer = new ResizeObserver(resize)
      observer.observe(port)
    },
    reset() {
      if (port && top) {
        port.scrollTop = top = 0
        update()
      }
    }
  }
}
