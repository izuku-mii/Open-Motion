# Pasang Open-Motion di Elysia (Zero-Shou-Api)

1. Salin isi folder `web/` ke `public/motion/` di project API.
2. Salin `open-motion.plugin.js` ke project API.
3. Di app Elysia:

```js
import { shouuCors, openMotion } from './open-motion.plugin.js'

app
  .use(shouuCors())   // CORS untuk /download/* (domain lain bisa akses API)
  .use(openMotion())  // sajikan web di /motion/
```

4. Buka `https://api.shouu.biz.id/motion/`.

Import link Alight Motion memakai:
- `GET /download/alightmotion/project?url=<link share>`
- `GET /download/file/<nama>.zip` (nama diambil dari `result.path`, `/home/container/tmp/` dibuang)

Jika route `/download/file` menulis langsung ke `res` (gaya Node), tambahkan
`res.setHeader('Access-Control-Allow-Origin', '*')` di fungsi `serve`.
