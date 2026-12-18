// Run only for this comparison. No generated module is served or imported by Trace.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { modules, packages, versions } from './fixtures.mjs'

const { minify } = await import(pathToFileURL(resolve(modules, 'terser/main.js')))
const out = resolve(process.env.OUT_DIR)
const files = ['trace.js', ...['bind', 'sync', 'persist', 'router', 'form'].map(n => 'plugins/' + n + '.js')]
const gzip = bytes => gzipSync(bytes, { level: 9 }).length
const inputs = ['bench/row.js', 'tests/chromium/browser.mjs', 'tests/chromium/timing.mjs',
  ...['fixtures.mjs', 'workload.js', 'driver.js', 'verify.js', 'trace-view.js', 'trace-app.js', 'native-view.js', 'vue-view.js',
  'order.mjs', 'run.mjs', 'memory.mjs', 'memory-sample.mjs', 'profile.mjs', 'profile-runs.mjs', 'heap.mjs', 'cycles.mjs',
  'stats.mjs', 'gc.mjs', 'cold.mjs', 'cold-stats.mjs', 'cold-views.mjs', 'cold-report.mjs'].map(file => 'tests/chromium/vue/' + file)]
const workload = Object.fromEntries(inputs.map(file => [
  file, createHash('sha256').update(readFileSync(new URL('../../../' + file, import.meta.url))).digest('hex')
]))
const rows = []
for (const file of [...files, ...Object.values(packages)]) {
  const trace = files.includes(file)
  const source = readFileSync(trace ? new URL('../../../' + file, import.meta.url) : resolve(modules, file))
  const { code } = await minify(source.toString(), { module: true })
  rows.push({
    engine: trace ? 'trace' : 'vue', file,
    sha256: createHash('sha256').update(source).digest('hex'),
    bytes: source.length, gzip: gzip(source), minGzip: gzip(code)
  })
}
console.table(rows.map(({ file, bytes, gzip, minGzip }) => ({ file, bytes, gzip, minGzip })))
mkdirSync(out, { recursive: true })
writeFileSync(resolve(out, 'sizes.json'), JSON.stringify({ versions, node: process.version, zlib: process.versions.zlib, workload, rows }))
