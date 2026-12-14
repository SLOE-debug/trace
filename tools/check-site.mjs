// Check literal references in the exported files under a non-root URL.
// Browser tests cover navigation computed at runtime and the sandbox import map.
import { readdir, readFile } from 'node:fs/promises'
import { extname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const entries = await readdir(root, { recursive: true, withFileTypes: true })
const files = new Set(entries.filter(entry => entry.isFile()).map(entry =>
  relative(root, entry.parentPath + sep + entry.name).split(sep).join('/')
))
const base = new URL('https://example.invalid/site/')
const imports = /(?:^\s*(?:import|export)\s+(?:[^'";]*?\sfrom\s*)?|new URL\(\s*)['"]([^'"]+)['"]/gm
const patterns = {
  '.html': /\b(?:href|src)=["']([^"']+)["']/gi,
  '.md': /\]\(([^)\s]+)\)/g,
  '.css': /(?:url\(\s*|@import\s+)['"]?([^'")\s]+)/g,
  '.mjs': imports, '.js': imports
}

let count = 0
const missing = []
function check(file, link) {
  if (link.startsWith('node:') && file.endsWith('.mjs')) return
  if (link.startsWith('https://') && file.endsWith('.md')) return
  const url = new URL(link, new URL(file, base))
  const path = decodeURIComponent(url.pathname.slice(base.pathname.length))
  const target = url.pathname.endsWith('/') ? path + 'index.html' : path
  if (link.startsWith('/') || !url.href.startsWith(base.href) || !files.has(target)) {
    missing.push(`${file} → ${link}`)
  }
  count++
}

for (const file of files) {
  const pattern = patterns[extname(file)]
  if (!pattern) continue
  const source = await readFile(root + file, 'utf8')
  for (const [, link] of source.matchAll(pattern)) {
    if (file.startsWith('play/examples/') && link === 'trace') check(file, '../../trace.js')
    else if (file.startsWith('play/examples/') && link.startsWith('plugins/')) check(file, '../../' + link)
    else check(file, link)
  }
}
if (missing.length) throw Error('静态链接检查失败\n' + missing.join('\n'))
console.log(`已核对 ${files.size} 个文件中的 ${count} 处站内引用。`)
