import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launch, settle } from '../browser.mjs'
import { install, open } from './fixtures.mjs'
import { engines } from './order.mjs'

// Separate runs, so heap snapshot collection cannot change the timed or peak samples.
const out = resolve(process.env.OUT_DIR)
mkdirSync(out, { recursive: true })
const h = await launch()
const { page, cdp } = h

async function snapshot(name) {
  await settle(page)
  await cdp.send('HeapProfiler.collectGarbage')
  const chunks = []
  const add = ({ chunk }) => chunks.push(chunk)
  cdp.on('HeapProfiler.addHeapSnapshotChunk', add)
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
  cdp.off('HeapProfiler.addHeapSnapshotChunk', add)
  const json = chunks.join('')
  const { snapshot, nodes } = JSON.parse(json)
  if (nodes.length !== snapshot.meta.node_fields.length * snapshot.node_count) throw Error('堆快照不完整')
  writeFileSync(resolve(out, name + '.heapsnapshot'), json)
  console.log(name, snapshot.node_count)
}

try {
  await install(page)
  for (const engine of engines) {
    await open(h, engine)
    await cdp.send('HeapProfiler.enable')
    await page.evaluate(() => duel.prepare({ group: 'large', op: 'select' }))
    await snapshot(engine + '-large')
    await page.evaluate(() => duel.dispose())
    await snapshot(engine + '-idle')
    await cdp.send('HeapProfiler.disable')
    h.check()
  }
} finally { await h.browser.close() }
