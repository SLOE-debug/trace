import { html } from '../trace.js'

const paths = {
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2',
  redo: 'm15 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2',
  plus: 'M12 5v14M5 12h14',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.5 15.5 21 21',
  all: 'M3.5 5h6v6h-6zM14.5 5h6v6h-6zM3.5 15h6v5h-6zM14.5 15h6v5h-6z',
  sort: 'M4 6h16M4 12h11M4 18h6',
  down: 'M12 4v16m-6-6 6 6 6-6',
  up: 'M12 20V4m-6 6 6-6 6 6',
  chevron: 'm6 9 6 6 6-6',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15m-9 4v7m4-7v7',
  file: 'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4',
  empty: 'M4 5h16l2 10v4H2v-4L4 5Zm-2 9h6l1 2h6l1-2h6',
  test: 'M8 3h8M10 3v6l-6 10q-1 2 1 2h14q2 0 1-2L14 9V3M8 14h8'
}

export function icon(name) {
  return html`<svg class="icon" width="16" height="16" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true"><path d=${paths[name]}></path></svg>`
}
