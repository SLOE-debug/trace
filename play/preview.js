// Load local modules once from the site origin. The isolated frame needs no CORS headers.
const plugins = ['bind', 'sync', 'form', 'persist', 'router', 'viewport', 'row-window']

export async function read(path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw Error(`无法加载 ${path}（HTTP ${response.status}）`)
  return response.text()
}

export async function resources() {
  const [frame, css, trace, ...files] = await Promise.all([
    read('./frame.html'), read('./preview.css'), read('../trace.js'),
    ...plugins.map(name => read(`../plugins/${name}.js`))
  ])
  const modules = { trace }
  // Blob modules have no relative directory. Relocate the two known imports in our own
  // modules to their import-map names. The code from the editor is passed through verbatim.
  plugins.forEach((name, i) => {
    modules[`plugins/${name}.js`] = files[i]
      .replace("from '../trace.js'", "from 'trace'")
      .replace("from './viewport.js'", "from 'plugins/viewport.js'")
  })
  return { frame, modules, css }
}

export function preview(host, status, error) {
  let cancel
  function report(state, message = '') {
    status.dataset.state = state
    status.textContent = { wait: '等待运行', run: '正在运行', error: '运行出错', ok: '已运行' }[state]
    error.textContent = message
    error.hidden = !message
  }
  function run({ frame, modules, css }, code) {
    cancel?.()
    report('run')
    const view = document.createElement('iframe')
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(() => report('error', '运行时间过长，请检查代码后重试。'), 8000)
    cancel = () => {
      clearTimeout(timer)
      port1.onmessage = null
      port1.close()
      port2.close()
      view.remove()
    }
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      if (data.error) report('error', data.error)
      else report('ok')
    }
    view.title = '运行结果'
    view.sandbox = 'allow-scripts'
    view.addEventListener('load', () => {
      view.contentWindow.postMessage({ code, modules, css }, '*', [port2])
    }, { once: true })
    view.srcdoc = frame
    host.replaceChildren(view)
  }
  return { report, run }
}
