// Size audit only. No files are generated or modified.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { budgetLabel, coreBudget, coreSize } from '../bench/duel/size-policy.mjs'

// Both documented invocations check the same byte limit.
const entries = process.argv.slice(2).filter(arg => arg !== '--hard')
if (entries.length !== 1) throw Error('请传入独立测量工具 Terser 的 main.js 路径')
const { minify } = await import(pathToFileURL(entries[0]))
const root = new URL('../', import.meta.url)
const limits = {
  'trace.js': coreBudget,
  'plugins/bind.js': 1536,
  'plugins/sync.js': 1023,
  'plugins/persist.js': 1023,
  'plugins/form.js': 1023,
  'plugins/router.js': 1023
}
for (const [file, limit] of Object.entries(limits)) {
  const source = readFileSync(new URL(file, root), 'utf8')
  if (file === 'trace.js' && /\bimport\b|\bexport\s+[^;]*?\sfrom\s+['"]/.test(source))
    throw Error('内核须是完整、独立的原生模块')
  const { code } = await minify(source, { module: true })
  const bytes = gzipSync(code, { level: 9 }).length
  console.log(file.padEnd(22), bytes, '/', limit, 'B')
  if (file === 'trace.js') {
    const { label, margin } = coreSize(bytes)
    console.log(`内核 ${label} · 预算 ${budgetLabel} · ${margin}`)
  }
  if (bytes > limit) process.exitCode = 1
}
