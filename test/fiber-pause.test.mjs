// The Fiber map is paused (FIBER_PAUSED in public/menu.js): nothing links to it and its address goes to the live page,
// except /fiber?preview=1, which opens it unindexed so its look can be seen before it comes back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { FIBER_PAUSED, VIEWS, GROUPS, menuHtml, viewsHtml } from '../public/menu.js'
import { usePage, llmsTxt } from '../use.mjs'
import { words } from '../cards.mjs'

const base = 'https://pulse.example'

test('the pause is one constant, and it is on', () => {
  assert.equal(FIBER_PAUSED, true)
})

test('nothing in the menu or the views leads to the Fiber map, in any language', () => {
  assert.deepEqual(VIEWS.map(([id]) => id), ['live'])
  assert.ok(!GROUPS.flatMap(([, rows]) => rows).some(([id, p]) => id === 'fiber' || p.startsWith('/fiber')))
  for (const lang of ['en', 'pt', 'zh']) {
    const t = words(lang)
    assert.ok(!menuHtml(t, { base, lang }).includes('/fiber'), `${lang} menu`)
    assert.equal(viewsHtml(t, { base, lang }), '', `${lang} views`)
  }
})

test('the use page and llms.txt do not offer the Fiber map or its API', () => {
  for (const lang of ['en', 'pt', 'zh']) {
    const html = usePage({ lang, base, url: `${base}/use` })
    assert.ok(!html.includes('id="fiber"') && !html.includes(`${base}/fiber`) && !html.includes('/api/fiber'), lang)
  }
  const txt = llmsTxt({ base })
  assert.ok(!/fiber map|\/api\/fiber|\/fiber\)/i.test(txt))
  assert.ok(txt.includes(`${base}/api/stream`), 'the live stream is still listed')
})

test('the code to bring it back is all still here', () => {
  for (const f of ['fiber.mjs', 'public/fiber.html', 'public/fiber.js', 'public/fiber.css']) assert.ok(fs.existsSync(new URL(`../${f}`, import.meta.url)), f)
})

const free = () => new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)) }) })
const get = (port, p) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p }, (res) => {
    let body = ''
    res.on('data', (c) => { body += c })
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
  }).on('error', reject)
})

test('on a running server: the address goes to the live page, the API says paused, the live page is fine', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-fp-'))
  const port = await free()
  const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, PULSE_OFFLINE: '1', GITHUB_TOKEN: 'offline' }, stdio: 'ignore' })
  try {
    for (let i = 0; i < 100; i++) { try { if ((await get(port, '/health')).status === 200) break } catch {} await new Promise((r) => setTimeout(r, 100)) }
    for (const [p, to] of [['/fiber', '/live'], ['/fiber?lang=pt', '/live?lang=pt'], ['/fiber.html', '/live'], ['/fiber?net=testnet&lang=zh', '/live?lang=zh']]) {
      const r = await get(port, p)
      assert.equal(r.status, 302, p)
      assert.equal(r.headers.location, to, p)
      assert.equal(r.headers['cache-control'], 'no-store', 'a temporary move: it must not stick in a cache')
    }
    // ?preview=1 opens the map, unindexed and in the Pulse look, and its API answers for it
    for (const p of ['/fiber?preview=1', '/fiber?preview=1&net=testnet&lang=pt']) {
      const r = await get(port, p)
      assert.equal(r.status, 200, p)
      assert.ok(r.body.includes('<meta name="robots" content="noindex">'), `${p} is not indexed`)
      assert.ok(r.body.includes('Archivo-latin-wght.woff2') && !r.body.includes('SpaceGrotesk') && !r.body.includes('<!--theme-->'), `${p} has the shared head`)
    }
    assert.equal((await get(port, '/fiber?preview=0')).status, 302)
    for (const p of ['/api/fiber?net=mainnet', '/api/fiber?net=testnet']) assert.equal((await get(port, p)).status, 200, p)
    assert.equal((await get(port, '/og/fiber.png')).status, 404)
    assert.equal((await get(port, '/')).status, 200)
    assert.equal((await get(port, '/health')).status, 200)
    assert.equal((await get(port, '/digest')).status, 200)
  } finally { child.kill(); fs.rmSync(dir, { recursive: true, force: true }) }
})
