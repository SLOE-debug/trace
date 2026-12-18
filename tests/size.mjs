// Size audit only. No files are generated or modified.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

if (!process.argv[2]) throw Error('请传入独立测量工具 Terser 的 main.js 路径')
const { minify } = await import(pathToFileURL(process.argv[2]))
const root = new URL('../', import.meta.url)
const preferred = 3891, hard = 4096
const limits = {
  'trace.js': process.argv.includes('--hard') ? hard : preferred,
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
  if (file === 'trace.js' && bytes > preferred) {
    const delta = bytes - hard
    console.warn('内核超出 3.8 KiB 目标', bytes - preferred, 'B。原 4 KiB 预算',
      delta > 0 ? '超出' : '剩余', Math.abs(delta), 'B')
  }
  if (bytes > limit) process.exitCode = 1
}
