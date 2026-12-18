// A separate hand-written control. The ordinary Trace templates never import it.
import { each, selector } from '../trace.js'
import { fixedId, nativeRow } from '../bench/row.js'
import { application } from './trace-app.js'
export { flush, verifyIdle } from './trace-app.js'

export const create = application({
  list(s) {
    const selected = selector(() => s.current)
    return each(() => s.rows, fixedId, nativeRow(selected))
  }
})
