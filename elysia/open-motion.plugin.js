// open-motion.plugin.js
// Sajikan Open-Motion dari server Elysia yang sama dengan API (same-origin, tanpa CORS).
// Pasang: taruh isi Open-Motion-main/ di ./public/motion/ lalu:
//   import { openMotion } from './open-motion.plugin.js'
//   app.use(openMotion())            // buka https://api.shouu.biz.id/motion/
import { Elysia } from 'elysia'
import { readFile, stat } from 'node:fs/promises'
import { brotliCompressSync, constants } from 'node:zlib'
import path from 'node:path'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm'
}
const TEXT = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.md', '.txt', '.svg'])

export const openMotion = (dir = './public/motion', prefix = '/motion') => {
  const root = path.resolve(dir)
  const cache = new Map() // file -> { mtime, raw, br }

  async function load(file) {
    const info = await stat(file)
    if (!info.isFile()) return null
    const hit = cache.get(file)
    if (hit && hit.mtime === info.mtimeMs) return hit
    const raw = await readFile(file)
    const ext = path.extname(file).toLowerCase()
    // index.html ~10 MB: kompres brotli sekali, simpan di memori
    const br = TEXT.has(ext) && raw.length > 1024
      ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })
      : null
    const entry = { mtime: info.mtimeMs, raw, br }
    cache.set(file, entry)
    return entry
  }

  const serve = async ({ params, request }) => {
    let rel = decodeURIComponent(params['*'] || '')
    if (!rel || rel.endsWith('/')) rel += 'index.html'
    const file = path.resolve(root, rel)
    if (file !== root && !file.startsWith(root + path.sep)) return new Response('Forbidden', { status: 403 })

    let entry
    try { entry = await load(file) } catch { entry = null }
    if (!entry) return new Response('Not found', { status: 404 })

    const ext = path.extname(file).toLowerCase()
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // html & service worker selalu segar; aset boleh di-cache
      'Cache-Control': ext === '.html' || rel === 'sw.js' ? 'no-cache' : 'public, max-age=86400',
      Vary: 'Accept-Encoding'
    }
    const acceptsBr = /\bbr\b/.test(request.headers.get('accept-encoding') || '')
    if (entry.br && acceptsBr) {
      headers['Content-Encoding'] = 'br'
      return new Response(entry.br, { headers })
    }
    return new Response(entry.raw, { headers })
  }

  return new Elysia({ name: 'open-motion' })
    .get(prefix, ({ set }) => { set.status = 301; set.headers.location = prefix + '/' })
    .get(prefix + '/', serve)
    .get(prefix + '/*', serve)
}

// ---------------------------------------------------------------------------
// CORS agar Open-Motion di domain lain (GitHub Pages, file lokal, dll.) bisa
// memanggil API. Pasang SEBELUM route lain:
//   import { shouuCors } from './open-motion.plugin.js'
//   app.use(shouuCors())
// Dibatasi ke /download/* secara bawaan; ubah `match` kalau perlu.
// ---------------------------------------------------------------------------
export const shouuCors = ({ origin = '*', match = /^\/download\// } = {}) => {
  const base = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Type, Content-Disposition',
    'Access-Control-Max-Age': '86400'
  }
  return new Elysia({ name: 'shouu-cors' })
    .onRequest(({ request, set }) => {
      const { pathname } = new URL(request.url)
      if (!match.test(pathname)) return
      // Preflight dijawab langsung
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: base })
      for (const [k, v] of Object.entries(base)) set.headers[k] = v
    })
}
