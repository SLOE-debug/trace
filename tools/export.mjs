// Optional static hosting folder. Copy the source files byte for byte.
import { cp, mkdir, mkdtemp, readdir, realpath, rename, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)))
const output = join(root, 'dist')
const types = new Set(['.css', '.js', '.mjs', '.html', '.json', '.md', '.svg', '.txt', '.ts'])
const entries = [
  'index.html', 'main.js', 'llms.txt', 'pulse.svg', 'trace.js', 'trace.d.ts',
  'trace-inspector.js', 'trace-inspector.d.ts', 'app', 'styles', 'plugins', 'bench', 'lab', 'mesh', 'play',
  // References in bench/RESULTS.md and docs/verification.md.
  'docs/verification.md', 'tests/size.mjs', 'tests/chromium/README.md', 'tests/chromium/vue/README.md',
  'tests/chromium/ab.mjs', 'tests/chromium/browser.mjs', 'tests/chromium/timing.mjs'
]
const temp = await mkdtemp(join(root, '.site-'))
for (const file of entries) {
  await cp(join(root, file), join(temp, file), {
    recursive: true,
    filter: (_, dest) => (!extname(dest) || types.has(extname(dest))) &&
      !dest.slice(temp.length).split(/[\\/]/).some(part => part.startsWith('.'))
  })
}
await mkdir(join(temp, 'tests'), { recursive: true })
for (const file of await readdir(join(root, 'tests'))) {
  if (file === 'index.html' || file.endsWith('.js') && file !== 'types.js') {
    await cp(join(root, 'tests', file), join(temp, 'tests', file))
  }
}
if ((await readdir(root)).includes('dist')) {
  if (await realpath(output) !== output) throw Error('dist 不能是指向其他位置的链接')
  await rm(output, { recursive: true })
}
await rename(temp, output)
console.log('已复制静态站点到 dist，文件内容未编译或转换。')
