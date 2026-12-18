import { onTrace } from '../trace.js'
import { verify } from './verify.js'

export function healthCheck(ctx) {
  let host, scheduled, retry
  function run() {
    if (!host) return
    cancelAnimationFrame(scheduled)
    scheduled = 0
    clearTimeout(retry)
    const lamp = host.querySelector('#health'), error = host.querySelector('#problem')
    try {
      const { pending, checks } = verify(host, ctx)
      lamp.dataset.state = pending ? 'editing' : 'ok'
      lamp.textContent = pending ? '输入中 · 等待确认' : '同步一致 ✓'
      lamp.title = '已核对 ' + checks + ' 项，点击重新检查'
      error.hidden = true
      error.textContent = ''
      if (pending) retry = setTimeout(schedule, 150)
    } catch (e) {
      lamp.dataset.state = 'error'
      lamp.textContent = '同步异常'
      lamp.title = '点击重新检查'
      error.hidden = false
      error.textContent = e.message
    }
  }
  function schedule() {
    if (!scheduled && host) scheduled = requestAnimationFrame(run)
  }
  function attach(el) {
    host = el
    const events = new AbortController()
    for (const name of ['input', 'change', 'compositionstart', 'compositionend', 'focusout'])
      host.addEventListener(name, schedule, { signal: events.signal })
    const observer = new MutationObserver(schedule)
    for (const panel of host.querySelectorAll('.strips, .arena'))
      observer.observe(panel, { subtree: true, childList: true, attributes: true, characterData: true })
    const off = onTrace(schedule)
    schedule()
    return () => {
      host = null
      events.abort()
      clearTimeout(retry)
      cancelAnimationFrame(scheduled)
      observer.disconnect()
      off()
    }
  }
  return { run, attach }
}
