import { start } from './app/workbench.js'
import { inspect, refreshCount } from './trace-inspector.js'
import { rowWindow } from './plugins/row-window.js'

const virtual = new URLSearchParams(location.search).has('virtual')
const drawer = document.querySelector('#trace')
const viewport = rowWindow({ virtual, overscan: virtual ? 5 : 2, onSize: () => refreshCount(drawer) })
export const unmount = start(document.querySelector('#app'), ms => inspect(drawer, ms, './bench/', './lab/'), viewport)
