import { each, notify, own, track } from '../trace.js'
import { viewport } from './viewport.js'

// This signal belongs to the renderer. Scrolling never writes to stores or business history.
export function rowWindow(options = {}) {
  const range = {}
  const view = viewport(options, () => notify(range))
  return {
    attach: view.attach,
    reset: view.reset,
    rows(read, key, render) {
      own(view.dispose)
      return each(() => {
        if (options.virtual) track(range)
        return view.project(read())
      }, key, render)
    }
  }
}
