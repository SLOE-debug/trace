// Optional zero-install server for StackBlitz and local previews.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)))
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.txt': 'text/plain', '.md': 'text/plain', '.ts': 'text/plain',
  '.mp4': 'video/mp4', '.png': 'image/png'
}

createServer(async (req, res) => {
  function end(status) {
    res.writeHead(status)
    res.end()
  }
  if (!['GET', 'HEAD'].includes(req.method)) return end(405)
  try {
    const url = new URL(req.url, 'http://localhost')
    const path = decodeURIComponent(url.pathname)
    if (/[\\:\0]/.test(path) || path.split('/').some(p => p.startsWith('.'))) return end(404)
    let file = join(root, path)
    if (!path.endsWith('/') && (await stat(file)).isDirectory()) {
      res.setHeader('Location', url.pathname + '/' + url.search)
      return end(308)
    }
    if (path.endsWith('/')) file = join(file, 'index.html')
    file = await realpath(file)
    const type = types[extname(file)]
    if (!type || !file.startsWith(root + sep)) return end(404)
    const info = await stat(file)
    if (!info.isFile()) return end(404)
    res.writeHead(200, {
      'Content-Type': type.startsWith('text/') ? type + '; charset=utf-8' : type,
      'Content-Length': info.size,
      'Cache-Control': 'no-cache'
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  } catch {
    end(404)
  }
}).listen(Number(process.env.PORT || 4173), '127.0.0.1', function () {
  console.log('PulseBoard  http://127.0.0.1:' + this.address().port + '/')
})
