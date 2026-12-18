import { html } from '../trace.js'

const logo = new URL('../pulse.svg', import.meta.url).href

export function siteNav(active, root = active === 'board' ? './' : '../') {
  const board = active === 'board'
  const current = page => active === page ? 'page' : null
  function adapt(nav) {
    const small = matchMedia(board ? '(max-width: 1080px)' : '(max-width: 680px)')
    const resize = () => nav.toggleAttribute('popover', small.matches)
    resize()
    small.addEventListener('change', resize)
    return () => small.removeEventListener('change', resize)
  }
  return html`<div class="site-primary">
    <button class="nav-toggle icon-button" popovertarget="site-links" aria-label="页面导航">
      <svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
        <path d="M2 4h12M2 8h12M2 12h12"></path>
      </svg>
    </button>
    <a class="site-brand" href=${root} aria-label="PulseBoard">
      <img src=${logo} width="28" height="28" alt="">PulseBoard
    </a>
    <nav id="site-links" aria-label="主导航" ref=${adapt}>
      <a href=${root} aria-current=${current('board')}>工作台</a>
      <a href=${root + 'lab/'} aria-current=${current('lab')}>实战示例</a>
      <a href=${root + 'mesh/'} aria-current=${current('mesh')}>联动沙盘</a>
      <a href=${root + 'play/'} aria-current=${current('play')}>游乐场</a>
      <a href=${root + 'bench/'} aria-current=${current('bench')}>性能测试</a>
    </nav>
  </div>`
}
