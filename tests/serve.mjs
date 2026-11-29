import { createServer } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const prefix = '/shotoku-challenge/'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' }

createServer((request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname
  const file = join('dist', path === prefix ? 'index.html' : path.slice(prefix.length))
  if (!path.startsWith(prefix) || !types[extname(file)] || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'Content-Type': types[extname(file)] })
  createReadStream(file).pipe(response)
}).listen(4173, '127.0.0.1')
