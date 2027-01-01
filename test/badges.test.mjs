// The year badge: the 32 bytes, who may ask, where it goes and when. GitHub is played by a server here, the chain by a
// list. test-node/badges.mjs does the chain part on a local node.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { encodeYear, decodeYear, isOf, yearCard } from '../year-badge.mjs'
import { openYear, claimStore, round, startBadges, collectionName, lessonsKey, describe } from '../badges.mjs'
import { LEVELS, encodeLessons, isLessonsOf } from '../lesson-badge.mjs'
import { accountPage } from '../account-page.mjs'
import { wrappedYear } from '../wrapped.mjs'
import { Awards } from '../sorus-awards.mjs'
import { networkOf, limiter, sessionStore } from '../sessions.mjs'
import { balances } from '../balance.mjs'

const X = { login: 'Octo-Cat', year: 2026, commits: 521, months: [0, 0, 17, 11, 0, 2, 1, 0, 43, 103, 334, 10], best: 10, weeks: 18, top: 4, rank: 12, people: 362, since: '2025-11' }

test('the 32 bytes give every number back, and name one login', () => {
  const c = encodeYear(X), d = decodeYear(c)
  assert.match(c, /^0x[0-9a-f]{64}$/)
  assert.deepEqual([d.year, d.day, d.commits, d.best, d.weeks, d.weeksOf, d.top, d.rank, d.people, d.sinceMonth, d.sinceYear], [2026, '2026-12-31', 521, 10, 18, 52, 4, 12, 362, 10, 2025])
  assert.deepEqual([d.levels[0], d.levels[10]], [0, 8]); assert.ok(d.levels[6] >= 1)
  assert.ok(isOf(c, 'octo-cat')); assert.ok(!isOf(c, 'octo-cat2')); assert.ok(!isOf('0x' + '00'.repeat(32), 'octo-cat'))
})
test('the largest values fit and larger ones are refused', () => {
  const big = { ...X, commits: 0xffffff, months: Array(12).fill(0xffffff), rank: 65535, people: 65535, weeks: 53, top: 100, since: '2255-12' }
  assert.equal(decodeYear(encodeYear(big)).commits, 0xffffff)
  for (const bad of [{ commits: 0x1000000 }, { rank: 65536 }, { weeks: 54 }, { since: '2256-01' }, { since: '2025-13' }, { months: [1] }, { commits: 1.5 }]) assert.throws(() => encodeYear({ ...X, ...bad }))
})
test('the card names only its own login and lets nothing in', () => {
  const c = encodeYear(X)
  assert.ok(yearCard(c, { login: 'Octo-Cat' }).includes('>@Octo-Cat<')); assert.ok(!yearCard(c, { login: 'someone' }).includes('someone'))
  assert.ok(!yearCard(c, { words: { weeks: '<script>' } }).includes('<script>'))
  for (const lang of ['en', 'pt', 'zh']) assert.ok(!/[{}]|undefined|NaN/.test(accountPage({ lang, base: 'https://p', year: 2026, open: true, send: true, s: { login: 'Octo-Cat', uid: 1 }, content: c }).match(/<svg xmlns[^]*?<\/svg>/)[0]), lang)
})
test('a year opens on 8 January and closes with the month', () => {
  const at = (s) => Date.parse(s), y = (s) => openYear(new Date(at(s)).getUTCMonth() === 0 ? 2026 : new Date(at(s)).getUTCFullYear(), at(s))
  assert.deepEqual(['2026-12-31T23:59:59Z', '2027-01-07T23:59:59Z', '2027-01-08T00:00:00Z', '2027-01-31T23:59:59Z', '2027-02-01T00:00:00Z'].map(y), [null, null, 2026, 2026, null])
})

// the round, on a chain that is a list
const ME = '0x' + '11'.repeat(32), W = (i) => '0x' + String(i).padStart(64, '0')
function chain() {
  const cols = [], put = (c, list) => list.map((x) => { c.badges.push({ owner: x.to, content: x.content, number: c.badges.length + 1 }); return c.badges.length })
  const draft = (run) => ({ async check() { return { fee: 1n, cycles: 2n, tx: { toBytes: () => new Uint8Array(3) } } }, async send() { return { ...run(), hash: '0xabc' } } })
  return {
    cols, async collections() { return cols }, async badgesIn(id) { return cols.find((c) => c.id === id).badges }, async history() { return [{ hash: '0xold' }] },
    create: (_, o) => draft(() => { const c = { id: 'id', name: o.name, organizer: ME, bound: o.bound, badges: [] }; cols.push(c); return { collection: c.id, numbers: put(c, o.issue) } }),
    issue: (_, id, to) => draft(() => { const c = cols[0]; return { collection: id, issued: put(c, to).map((number, i) => ({ number, owner: to[i].to })) } }),
  }
}
const setup = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'badges-')), sorus = chain(), signer = { getRecommendedAddressObj: async () => ({ script: { hash: () => ME } }) }
  const awards = new Awards({ sorus, signer, describe: (_, y) => ({ name: collectionName(y), max: 9 }) }), logs = []
  const claim = (uid, login, w = uid) => ({ year: 2026, uid, login, owner: W(w), address: 'ckt1', content: encodeYear({ ...X, login }), at: 0, number: null })
  return { dir, sorus, logs, claim, run: (store, send = true) => round({ store, sorus, organizer: ME, awards, send, log: (o, m) => logs.push(m) }) }
}
test('a rehearsal sends nothing; a round gives each wallet the numbers of its own year, bound', async () => {
  const s = setup(), store = claimStore(s.dir); store.add(s.claim(1, 'ana')); store.add(s.claim(2, 'rui'))
  await s.run(store, false); assert.equal(s.sorus.cols.length, 0); assert.equal(store.waiting().length, 2)
  await s.run(store); const [c] = s.sorus.cols
  assert.equal(c.bound, true); assert.deepEqual(c.badges.map((b) => [b.owner, isOf(b.content, 'ana'), isOf(b.content, 'rui')]), [[W(1), true, false], [W(2), false, true]])
  assert.deepEqual(claimStore(s.dir).all().map((x) => [x.number, x.tx]), [[1, '0xabc'], [2, '0xabc']])
})
test('with the file lost, a login gets no second badge and a wallet does not take the one of another', async () => {
  const s = setup(), first = claimStore(s.dir); first.add(s.claim(1, 'ana')); await s.run(first)
  fs.rmSync(path.join(s.dir, 'badges.json'))
  const store = claimStore(s.dir); store.add(s.claim(1, 'ana', 7)); store.add(s.claim(2, 'rui', 1)); await s.run(store)
  assert.equal(s.sorus.cols[0].badges.length, 1)
  assert.deepEqual(store.all().map((c) => [c.login, c.number, c.tx]), [['ana', 1, '0xold']])
})
test('a key that may only issue makes no collection, and issues in the one that is there', async () => {
  const s = setup(), store = claimStore(s.dir), ISSUER = { getRecommendedAddressObj: async () => ({ script: { hash: () => W(99) } }) }
  const awards = new Awards({ sorus: s.sorus, signer: ISSUER, organizer: ME, describe: (_, y) => ({ name: collectionName(y), max: 9 }) }), go = () => round({ store, sorus: s.sorus, organizer: ME, awards, send: true, log: (o, m) => s.logs.push(m) })
  store.add(s.claim(1, 'ana')); await go(); assert.equal(s.sorus.cols.length, 0); assert.equal(store.waiting().length, 1); assert.match(s.logs.at(-1), /not given/)
  s.sorus.cols.push({ id: 'id', name: collectionName(2026), organizer: ME, bound: true, badges: [] }); await go(); assert.deepEqual(s.sorus.cols[0].badges.map((b) => b.owner), [W(1)])
})
test('a file that cannot be read is not written over', () => {
  const s = setup(); fs.writeFileSync(path.join(s.dir, 'badges.json'), '{"claims":['); assert.throws(() => claimStore(s.dir))
  assert.equal(fs.readFileSync(path.join(s.dir, 'badges.json'), 'utf8'), '{"claims":[')
})

// the pages, on a server, with GitHub played here
const YEAR = wrappedYear(), week = (d) => Math.floor(Date.parse(d) / 1000)
const free = () => new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)) }) })
const USERS = { ana: { login: 'Alice', id: 1, created_at: '2015-01-01T00:00:00Z' }, taken: { login: 'bob', id: 2, created_at: `${YEAR}-06-01T00:00:00Z` }, none: { login: 'nobody', id: 3, created_at: '2015-01-01T00:00:00Z' }, carol: { login: 'carol', id: 4, created_at: '2015-01-01T00:00:00Z' } }
const ADDR = 'ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqgez3evatadtjwvdwvxc7y90rmlef0yzwgl6m55t'
let hub, hubPort, child, off, port, offPort, dir, dir2
const OWNER = '0xa14e9db58a16b4c5a60b7741349b8f8998b2138f502ed5bd48b1867259e47afc'
const link = (uid, login, owner = OWNER) => ({ uid, login, made: '2015-01-01T00:00:00Z', owner, address: ADDR, at: 0 })
const seen = { challenge: '', deleted: 0, scope: null }
before(async () => {
  hub = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c
    const j = b ? JSON.parse(b) : {}, out = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }
    if (q.url === '/login/oauth/access_token') return out(j.client_secret === 's3cret' && USERS[j.code] && crypto.createHash('sha256').update(j.code_verifier).digest('base64url') === seen.challenge ? { access_token: 't-' + j.code } : { error: 'bad_verification_code' })
    if (q.url === '/user') return out(USERS[(q.headers.authorization || '').slice(9)] || {})
    if (q.method === 'DELETE') { seen.deleted++; r.writeHead(204); return r.end() }
    r.writeHead(404); r.end()
  })
  await new Promise((r) => hub.listen(0, '127.0.0.1', r)); hubPort = hub.address().port
  const history = JSON.stringify({ repos: { 'a/one': { at: Date.now(), rows: [[week(`${YEAR}-01-07T00:00:00Z`), 'Alice', 5], [week(`${YEAR}-01-07T00:00:00Z`), 'bob', 9], [week(`${YEAR}-03-04T00:00:00Z`), 'carol', 1]] } } })
  ;[dir, dir2] = [1, 2].map(() => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'badges-')); fs.writeFileSync(path.join(d, 'history.json'), history); return d })
  fs.writeFileSync(path.join(dir, 'badges.json'), JSON.stringify({ claims: [], links: [link(1, 'Alice')] }))
  port = await free(); offPort = await free()
  const run = (p, d, env) => spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(p), DATA_DIR: d, PULSE_OFFLINE: '1', GITHUB_TOKEN: 'offline', PUBLIC_URL: '', ...env }, stdio: 'ignore' })
  const set = { PULSE_GITHUB_ID: 'cid', PULSE_GITHUB_SECRET: 's3cret', PULSE_BADGES_KEY: '0x' + '22'.repeat(32), PULSE_BADGES_ORGANIZER: ME, PULSE_BADGES_YEAR: String(YEAR), PULSE_GITHUB_WEB: `http://127.0.0.1:${hubPort}`, PULSE_GITHUB_API: `http://127.0.0.1:${hubPort}` }
  child = run(port, dir, { ...set, PULSE_BADGES: 'rehearse' })
  off = run(offPort, dir2, { ...set, PULSE_BADGES: '' })
  for (const p of [port, offPort]) { let ok = false; for (let i = 0; i < 150 && !ok; i++) { try { ok = (await fetch(`http://127.0.0.1:${p}/health`)).ok } catch {} if (!ok) await new Promise((r) => setTimeout(r, 100)) } assert.ok(ok, 'server did not start') }
})
after(() => { child?.kill(); off?.kill(); hub?.close(); for (const d of [dir, dir2]) fs.rmSync(d, { recursive: true, force: true }) })
const at = (p, o = {}) => fetch(`http://127.0.0.1:${port}${p}`, { redirect: 'manual', ...o })
const jar = (r) => r.headers.getSetCookie().filter((c) => !/=;/.test(c)).map((c) => c.split(';')[0]).join('; ')
async function login(code) {
  const s = await at('/badges/start?lang=en'), to = new URL(s.headers.get('location')); seen.challenge = to.searchParams.get('code_challenge'); seen.scope = to.searchParams.get('scope')
  assert.equal(to.searchParams.get('redirect_uri'), `http://127.0.0.1:${port}/badges/github`)
  return { state: to.searchParams.get('state'), first: jar(s), back: () => at(`/badges/github?code=${code}&state=${to.searchParams.get('state')}`, { headers: { cookie: jar(s) } }) }
}
const enter = async (code) => { const r = await (await login(code)).back(); assert.match(r.headers.get('location'), /\/account\?lang=en$/); return jar(r) }
const show = async (c) => (await at('/account?lang=en', { headers: { cookie: c } })).text()
const file = () => JSON.parse(fs.readFileSync(path.join(dir, 'badges.json'), 'utf8'))
const get = (c, h = {}) => at('/account/badge?lang=en', { method: 'POST', headers: { cookie: c, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/x-www-form-urlencoded', ...h } })

test('off, nothing of it is there', async () => {
  for (const p of ['/account', '/badges/year', '/badges/start', '/badges/github']) assert.equal((await fetch(`http://127.0.0.1:${offPort}${p}`, { redirect: 'manual' })).status, 404)
  assert.ok(!(await (await fetch(`http://127.0.0.1:${offPort}/privacy?lang=en`)).text()).includes('id="account"')); assert.ok(!(await (await fetch(`http://127.0.0.1:${offPort}/wrapped/Alice?lang=en`)).text()).includes('/account'))
  assert.ok((await (await at('/privacy?lang=en')).text()).includes('id="account"')); assert.ok((await (await at('/wrapped/Alice?lang=en')).text()).includes('/account?lang=en#badge'))
})
test('the login asks for no scope, and an answer with another state is refused', async () => {
  const l = await login('ana'); assert.equal(seen.scope, null)
  for (const [p, cookie] of [[`/badges/github?code=ana&state=${l.state}`, ''], ['/badges/github?code=ana&state=other', l.first], [`/badges/github?state=${l.state}`, l.first], [`/badges/github?code=wrong&state=${l.state}`, l.first]]) { const r = await at(p, { headers: { cookie } }); assert.match(r.headers.get('location'), /e=login/); assert.equal(jar(r), '') }
  const n = seen.deleted; assert.ok(jar(await l.back()).startsWith('pulse=')); await new Promise((r) => setTimeout(r, 200)); assert.equal(seen.deleted, n + 1, 'the token is given back')
})
test('a cookie that was not given here is nobody, and the old one is taken away', async () => {
  const c = await enter('ana'); assert.match(await show(c), /@Alice/)
  for (const x of [c + 'x', c.slice(0, -1), 'pulse=', 'yb=eyJsb2dpbiI6IkFsaWNlIn0.x']) assert.match(await show(x), /Continue with GitHub/)
  const r = await at('/badges/year?lang=en', { headers: { cookie: 'yb=x' } }); assert.equal(r.status, 303); assert.match(r.headers.get('location'), /\/account\?lang=en$/); assert.match(r.headers.get('set-cookie'), /^yb=; Path=\/badges; Max-Age=0/)
})
test('the account button is the same for everyone, on every page, and the pages allow only our scripts', async () => {
  const c = await enter('ana')
  for (const p of ['/wrapped?lang=en', '/privacy?lang=en', '/live?lang=en', '/?lang=en', '/use?lang=en', '/method?lang=en']) {
    const [a, b] = await Promise.all([at(p), at(p, { headers: { cookie: c } })]), [x, y] = [await a.text(), await b.text()]
    assert.equal(x, y, p); assert.ok(!y.includes('Alice@'), p)
    assert.ok(p.startsWith('/live') ? x.includes('name="pulse-account"') : x.includes('class="pm-acct"'), p)
    const csp = a.headers.get('content-security-policy'); assert.match(csp, /default-src 'none'; script-src 'self'( 'sha256-[^']+')*;/, p); assert.equal(a.headers.get('x-content-type-options'), 'nosniff')
    const inline = [...x.matchAll(/<script(?![^>]*\ssrc=)(?![^>]*json")[^>]*>([^]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`)
    for (const h of inline) assert.ok(csp.includes(h), `${p}: a script of ours is not allowed`)
  }
  assert.ok(!(await (await fetch(`http://127.0.0.1:${offPort}/privacy?lang=en`)).text()).includes('pm-acct'))
})
test('no commits, and an account younger than its commits, get no form', async () => {
  assert.match(await show(await enter('none')), /No commits by @nobody/)
  const c = await enter('taken'), h = await show(c); assert.match(h, /younger than the first commit/); assert.ok(!h.includes('/account/badge'))
  await get(c); assert.deepEqual(file().claims, [])
})
test('only a linked wallet gets it, asked for on this page and nowhere else, once', async () => {
  const c = await enter('ana'), other = await enter('carol')
  assert.match(await show(c), /anyone can find out that this wallet is yours/); assert.match(await show(c), /Get my badge/)
  assert.match(await show(other), /Connect my wallet/); assert.match(await show(other), /Connect your wallet first/); assert.ok(!(await show(other)).includes('Get my badge'))
  assert.ok(!/id="wallet"/.test(await (await at('/account?lang=en')).text()), 'GitHub first')
  await get(other); assert.equal((await get(c, { origin: 'https://evil.example' })).status, 403); await get(''); assert.deepEqual(file().claims, [])
  await Promise.all([get(c), get(c)]); await get(c)
  const [x, ...more] = file().claims; assert.equal(more.length, 0); assert.equal(x.owner, OWNER); assert.ok(isOf(x.content, 'alice'))
  assert.match(await show(c), /Trial: nothing is sent/)
})

// the wallet steps, with the judge played here: it takes a proof that carries the nonce asked for and the lock
async function site({ links = [], claims = [], gone = [], now = Date.now(), prover, taughtBy, collections, env = {} } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'badges-')); fs.writeFileSync(path.join(d, 'badges.json'), JSON.stringify({ claims, links, gone })); if (gone.length) fs.writeFileSync(path.join(d, 'account.key'), 'k')
  const clock = { now }, judged = []
  prover ??= { busy: () => false, verify: async (j) => { judged.push(j); return j.tx.nonce === j.expect.nonce && j.tx.args === j.lock.args ? { ok: true, reason: '' } : { ok: false, reason: 'signature' } } }
  const b = await startBadges({ env: { PULSE_GITHUB_ID: 'cid', PULSE_GITHUB_SECRET: 's3cret', PULSE_BADGES_KEY: '0x' + '22'.repeat(32), PULSE_BADGES_ORGANIZER: ME, PULSE_BADGES: 'send', ...env, PULSE_GITHUB_WEB: `http://127.0.0.1:${hubPort}`, PULSE_GITHUB_API: `http://127.0.0.1:${hubPort}` }, dir: d, taughtBy, collections, yearOf: (l) => ({ ...X, login: l }), wrappedYear: (t) => { const x = new Date(t); return x.getUTCMonth() === 0 ? x.getUTCFullYear() - 1 : x.getUTCFullYear() }, offline: true, log() {}, clock: () => clock.now, prover })
  const s = http.createServer((q, r) => b.handle(q, r, new URL(q.url, base), { base, lang: 'en' }).then((x) => { if (x === false) { r.writeHead(404); r.end() } }))
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); s.unref(); const base = `http://127.0.0.1:${s.address().port}`
  const call = (p, { cookie = '', body, origin = base } = {}) => fetch(base + p, { redirect: 'manual', method: body === undefined ? 'GET' : 'POST', headers: { cookie, ...(body === undefined ? {} : { origin, 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const post = async (p, body, cookie, origin) => { const r = await call(p, { body, cookie, origin }); return { status: r.status, cookie: jar(r), ...(await r.json()) } }
  const enter = async (code) => { const r = await call('/badges/start'), to = new URL(r.headers.get('location')); seen.challenge = to.searchParams.get('code_challenge'); return jar(await call(`/badges/github?code=${code}&state=${to.searchParams.get('state')}`, { cookie: jar(r) })) }
  return { b, d, clock, judged, call, post, enter, data: () => JSON.parse(fs.readFileSync(path.join(d, 'badges.json'), 'utf8')), links: () => JSON.parse(fs.readFileSync(path.join(d, 'badges.json'), 'utf8')).links, end: () => { s.close(); s.closeAllConnections(); fs.rmSync(d, { recursive: true, force: true }) } }
}
const ADDR2 = 'ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqdav7nzzael0zrq8kqlajqkyv572mtul6q5xjwv8'
const args = async (a) => { const { ccc } = await import('@ckb-ccc/core'); return (await ccc.Address.fromString(a, new ccc.ClientPublicTestnet({ url: 'http://127.0.0.1:1' }))).script.args }
const good = (a, args) => ({ nonce: a.nonce, tx: { nonce: a.nonce, args } })

test('a wallet is linked by its own signature, never enters alone, and is unlinked all year', async () => {
  const s = await site({ now: Date.UTC(2026, 5, 1) }), c = await s.enter('ana'), lock = await args(ADDR)
  const a = await s.post('/badges/ask', { address: ADDR }, c); assert.equal(a.status, 200); assert.equal(a.ready, false)
  assert.equal((await s.post('/badges/prove', good(a, lock), c)).status, 200)
  assert.match(s.judged[0].expect.message, /github:Alice/); assert.equal(s.judged[0].lock.args, lock); assert.deepEqual(s.links().map((l) => [l.uid, l.owner]), [[1, OWNER]])
  for (const x of [undefined, 'pulse=x']) assert.deepEqual(await s.post('/badges/ask', { address: ADDR }, x).then((r) => [r.status, r.error]), [401, 'again'], 'without GitHub a wallet has no way in')
  const n = await s.post('/badges/ask', { address: ADDR }, c), alone = await s.post('/badges/prove', good(n, lock)); assert.equal(alone.error, 'proof'); assert.ok(!alone.cookie)
  assert.ok(!/id="wallet"/.test(await (await s.call('/account')).text()), 'no wallet button before GitHub')
  const h = await (await s.call('/account', { cookie: c })).text(); assert.match(h, /Unlink it/); assert.ok(!h.includes('/account/badge'), 'closed in June')
  assert.equal((await s.call('/account/unlink', { cookie: c, body: {}, origin: 'https://evil.example' })).status, 403); assert.equal(s.links().length, 1)
  await s.call('/account/unlink', { cookie: c, body: {} }); assert.deepEqual(s.links(), []); s.end()
})
test('whether a wallet is linked is said only to who proves it', async () => {
  const s = await site({ links: [link(1, 'Alice')] }), lock = await args(ADDR), lock2 = await args(ADDR2), d = await s.enter('carol')
  const [a, b] = [await s.post('/badges/ask', { address: ADDR }, d), await s.post('/badges/ask', { address: ADDR2 }, d)]
  assert.deepEqual([a, b].map((x) => [x.status, Object.keys(x).join()]), Array(2).fill([200, Object.keys(a).join()]))
  assert.equal((await s.post('/badges/prove', good(a, lock), d)).error, 'taken'); assert.equal((await s.post('/badges/prove', good(b, lock2), d)).status, 200); s.end()
})
test('a session ends: by hand, on every device, after 7 days unused and after 30 in all', async () => {
  const s = await site({ links: [link(1, 'Alice')] }), inside = async (c) => /@Alice/.test(await (await s.call('/account', { cookie: c })).text())
  const [a, b, c] = [await s.enter('ana'), await s.enter('ana'), await s.enter('ana')]; assert.ok(await inside(a))
  const out = await s.call('/account/out', { cookie: a, body: {} }); assert.match(out.headers.get('set-cookie'), /^pulse=; .*Max-Age=0/); assert.deepEqual([await inside(a), await inside(b)], [false, true])
  assert.match(await (await s.call('/account', { cookie: a })).text(), /Your session ended/)
  assert.equal((await s.call('/account/out-all', { cookie: b, body: {}, origin: 'https://evil.example' })).status, 403); assert.ok(await inside(c))
  await s.call('/account/out-all', { cookie: b, body: {} }); assert.deepEqual([await inside(b), await inside(c)], [false, false])
  const t0 = s.clock.now, day = 864e5, d = await s.enter('ana'); s.clock.now = t0 + 7 * day + 1; assert.equal(await inside(d), false)
  const e = await s.enter('ana'), t1 = s.clock.now; for (let i = 6; i < 30; i += 6) { s.clock.now = t1 + i * day; assert.ok(await inside(e), i) } s.clock.now = t1 + 30 * day + 1; assert.equal(await inside(e), false)
  assert.ok(!fs.readFileSync(path.join(s.d, 'sessions.json'), 'utf8').includes(e.slice(6)), 'the token is not in the file'); s.end()
})
test('an old session cannot change the wallet nor delete; a new link ends the other sessions', async () => {
  const s = await site({ links: [link(1, 'Alice')] }), c = await s.enter('ana'), other = await s.enter('ana'), lock2 = await args(ADDR2)
  s.clock.now += 601e3
  assert.equal((await s.post('/badges/ask', { address: ADDR2 }, c)).error, 'again')
  assert.match((await s.call('/account/delete', { cookie: c, body: {} })).headers.get('location'), /\/badges\/start\?lang=en&to=delete$/); assert.equal(s.links()[0].owner, OWNER)
  const n = await s.enter('ana'), a = await s.post('/badges/ask', { address: ADDR2 }, n); assert.equal((await s.post('/badges/prove', good(a, lock2), n)).status, 200)
  assert.notEqual(s.links()[0].owner, OWNER); assert.equal(s.links().length, 1)
  for (const [x, want] of [[c, false], [other, false], [n, true]]) assert.equal(/@Alice/.test(await (await s.call('/account', { cookie: x })).text()), want)
  s.end()
})
const JAN = Date.UTC(YEAR + 1, 0, 10)
const claimed = (uid, login, number, owner = OWNER) => ({ year: YEAR, uid, login, address: ADDR, owner, content: encodeYear({ ...X, year: YEAR, login }), at: 0, number, tx: number ? '0x7' : undefined })
test('deleting leaves a code and the number, and stops a second badge', async () => {
  const s = await site({ now: JAN, links: [link(1, 'Alice')], claims: [claimed(1, 'Alice', 7)] }), c = await s.enter('ana'), other = await s.enter('ana')
  assert.match(await (await s.call('/account', { cookie: c })).text(), /It is yours, number 7/)
  const r = await s.call('/account/delete', { cookie: c, body: {} }); assert.match(r.headers.get('location'), /e=deleted$/)
  const text = ['badges.json', 'sessions.json'].map((f) => fs.readFileSync(path.join(s.d, f), 'utf8')).join(); for (const x of ['Alice', ADDR, OWNER, '"uid"']) assert.ok(!text.includes(x), x)
  assert.deepEqual(s.data().gone.map((g) => [g.year, g.number]), [[YEAR, 7]]); assert.match(await (await s.call('/account', { cookie: other })).text(), /Continue with GitHub/)
  const again = await s.enter('ana'); assert.match(await (await s.call('/account', { cookie: again })).text(), /already had the/)
  s.b.store.join(link(1, 'Alice')); await s.call('/account/badge', { cookie: again, body: {} }); assert.deepEqual(s.data().claims, []); s.end()
})
test('unlinking forgets the address of a badge given, and drops one not sent yet; one being sent is settled after', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'badges-')), st = claimStore(d)
  st.add(claimed(1, 'ana', 3)); st.add(claimed(2, 'rui', null, W(2))); st.unlink(1); st.unlink(2); assert.deepEqual(st.all().map((c) => [c.uid, c.number, c.owner, c.address]), [[1, 3, null, null]])
  st.add(claimed(5, 'eva', null, W(5))); st.erase(5, true); assert.equal(st.waiting().length, 1); assert.ok(st.had(YEAR, 5)); assert.equal(st.of(YEAR, { uid: 5 }), null)
  st.done(st.waiting()[0], { collection: 'id', number: 9, hash: '0x9' }); st.settle(); assert.ok(claimStore(d).had(YEAR, 5)); assert.ok(!fs.readFileSync(path.join(d, 'badges.json'), 'utf8').includes('eva')); assert.ok(!st.had(YEAR, 6))
  fs.rmSync(path.join(d, 'account.key')); assert.throws(() => claimStore(d), /account.key/); fs.rmSync(d, { recursive: true, force: true })
})
test('who takes a login that was free sees nothing of who had it, and gets no badge of theirs', async () => {
  const s = await site({ now: JAN, claims: [claimed(99, 'Alice', 7)] }), c = await s.enter('ana'); assert.ok(!(await (await s.call('/account', { cookie: c })).text()).includes('number 7')); s.end()
  const t = setup(), store = claimStore(t.dir); store.add(t.claim(1, 'ana')); await t.run(store); store.add(t.claim(2, 'ana')); await t.run(store)
  assert.deepEqual(store.all().map((x) => [x.uid, x.number]), [[1, 1]]); assert.equal(t.sorus.cols[0].badges.length, 1)
})
test('a session kept from a wallet login is not in any more', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 's-')), token = 't'.repeat(43), h = crypto.createHash('sha256').update(token).digest('hex'), now = Date.now(), one = { h, uid: 1, login: 'Alice', made: '2020-01-01T00:00:00Z', start: now, seen: now }
  for (const [githubAt, want] of [[now, true], [0, false]]) { fs.writeFileSync(path.join(d, 'sessions.json'), JSON.stringify([{ ...one, githubAt }])); assert.equal(!!sessionStore(d).get(token), want) }
})
test('the login goes back only to places known here', async () => {
  const s = await site(), where = async (to) => { const r = await s.call('/badges/start?to=' + to), u = new URL(r.headers.get('location')); seen.challenge = u.searchParams.get('code_challenge'); return (await s.call(`/badges/github?code=ana&state=${u.searchParams.get('state')}`, { cookie: jar(r) })).headers.get('location').replace(/^http:\/\/[^/]+/, '') }
  assert.deepEqual([await where('delete'), await where('link'), await where('https://evil.example'), await where('constructor')], ['/account?lang=en&open=delete#data', '/account?lang=en#wallet-card', '/account?lang=en', '/account?lang=en']); s.end()
})
test('the balance is for who is in, and a node that is down is not a wallet with nothing', async () => {
  const s = await site({ links: [link(1, 'Alice')] }), c = await s.enter('ana'), no = await s.enter('carol')
  for (const x of ['', no]) assert.equal((await s.call('/account/balance', { cookie: x })).status, 401)
  const lock = { hash: () => 'a' }; let calls = 0, fail = false; const clock = { t: 0 }
  const m = balances({ client: { getCellsCapacity: async () => { calls++; if (fail) throw new Error('down'); return 5n } }, clock: () => clock.t })
  assert.deepEqual([(await m.of(lock)).free, (await m.of(lock)).free, calls], ['5', '5', 1]); clock.t = 61e3; fail = true; await assert.rejects(m.of(lock)); fail = false; assert.equal((await m.of(lock)).free, '5'); s.end()
})
test('a network counts as one, and one that asks too much does not shut out the others', () => {
  assert.deepEqual(['1.2.3.4', '::ffff:1.2.3.4', '2001:db8:0:1::5', '2001:0db8::1:9:9:9:9', '2001:db8:0:2::5', '::1'].map(networkOf), ['1.2.3.4', '1.2.3.4', '2001:db8:0:1::/64', '2001:db8:0:1::/64', '2001:db8:0:2::/64', '0:0:0:0::/64'])
  const over = limiter({ each: 2, all: 5, clock: () => 0, most: 3 }); assert.deepEqual(['a', 'a', 'a', 'a', 'a', 'b', 'b', 'c'].map(over), [false, false, true, true, true, false, false, false]); assert.equal(over('d'), true)
})
test('a proof is good once, for ten minutes, for the one who asked and the wallet named', async () => {
  const s = await site(), c = await s.enter('ana'), other = await s.enter('carol'), lock = await args(ADDR), want = () => s.post('/badges/ask', { address: ADDR }, c)
  let a = await want(); assert.equal((await s.post('/badges/prove', good(a, await args(ADDR2)), c)).error, 'proof'); assert.equal((await s.post('/badges/prove', good(a, lock), c)).error, 'proof', 'spent by the failed try')
  a = await want(); assert.equal((await s.post('/badges/prove', good(a, lock), other)).error, 'proof'); a = await want(); assert.equal((await s.post('/badges/prove', good(a, lock))).error, 'proof')
  a = await want(); assert.equal((await s.post('/badges/prove', good(a, lock), c, 'https://evil.example')).status, 403)
  assert.deepEqual(s.links(), [])
  a = await want(); s.clock.now += 601e3; assert.equal((await s.post('/badges/prove', good(a, lock), c)).error, 'proof'); s.clock.now -= 601e3
  a = await want(); assert.equal((await s.post('/badges/prove', good(a, lock), c)).status, 200); assert.equal((await s.post('/badges/prove', good(a, lock), c)).error, 'proof')
  assert.equal(s.links().length, 1); s.end()
})
test('a wallet belongs to one account, also when two prove it at once', async () => {
  const s = await site(), c = await s.enter('ana'), d = await s.enter('carol'), lock = await args(ADDR)
  const [a, b] = [await s.post('/badges/ask', { address: ADDR }, c), await s.post('/badges/ask', { address: ADDR }, d)]
  const r = await Promise.all([s.post('/badges/prove', good(a, lock), c), s.post('/badges/prove', good(b, lock), d)])
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]); assert.equal(s.links().length, 1); s.end()
})
test('what is not a testnet address, or too much, is refused; a full judge says so and keeps the nonce', async () => {
  let full = true
  const s = await site({ prover: { busy: () => full, verify: async () => ({ ok: true, reason: '' }) } }), c = await s.enter('ana')
  for (const [address, why] of [['hello', 'address'], [ADDR.slice(0, -1) + 'x', 'address'], ['ckb1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq', 'mainnet'], [{ a: 1 }, 'address'], [undefined, 'address']]) assert.equal((await s.post('/badges/ask', { address }, c)).error, why)
  assert.equal((await s.post('/badges/ask', { address: 'x'.repeat(200_001) }, c)).status, 413)
  const a = await s.post('/badges/ask', { address: ADDR }, c); assert.equal((await s.post('/badges/prove', { nonce: a.nonce, tx: {} }, c)).status, 503); full = false
  assert.equal((await s.post('/badges/prove', { nonce: a.nonce, tx: {} }, c)).status, 200)
  for (let i = 0; i < 30; i++) await s.post('/badges/ask', { address: 'x' }, c)
  assert.equal((await s.post('/badges/ask', { address: 'x' }, c)).status, 429); s.end()
})

// the badges of lessons
const IDS = Object.fromEntries(LEVELS.map((n) => [lessonsKey(n), W(n)])), SEVEN = { lessons: 7, projects: 3, first: '2026-03-02' }
test('the lessons badges are not offered until their collections are there, and the trial never opens with send', async () => {
  for (const [o, want] of [[{ collections: {} }, false], [{ collections: {}, env: { PULSE_BADGES_LESSONS: '1' } }, false], [{ collections: { ...IDS, [lessonsKey(25)]: undefined } }, false], [{ collections: {}, env: { PULSE_BADGES_LESSONS: '1', PULSE_BADGES: 'rehearse' } }, true], [{ collections: IDS }, true]]) {
    const s = await site({ links: [link(1, 'Alice')], taughtBy: () => SEVEN, ...o }), c = await s.enter('ana')
    assert.equal(/id="lessons"/.test(await (await s.call('/account', { cookie: c })).text()), want, JSON.stringify(o))
    await s.call('/account/lessons', { cookie: c, body: {} }); assert.equal(s.data().claims.length, want ? 2 : 0); s.end()
  }
})
test('each level reached is asked for once, by the GitHub number and not by the login', async () => {
  let n = 7
  const s = await site({ now: Date.UTC(2026, 5, 1), links: [link(1, 'Alice'), link(4, 'carol', W(4))], collections: IDS, taughtBy: (uid) => (uid === 1 ? { ...SEVEN, lessons: n } : null) })
  const c = await s.enter('ana'), d = await s.enter('carol'), page = async (x) => (await s.call('/account', { cookie: x })).text(), ask = (x, o) => s.call('/account/lessons', { cookie: x, body: {}, origin: o })
  assert.match(await page(c), /Get my 2 badges/); assert.match(await page(d), /No lesson from you yet/)
  assert.equal((await ask(c, 'https://evil.example')).status, 403); await ask(d); await ask(''); assert.deepEqual(s.data().claims, [])
  await Promise.all([ask(c), ask(c)]); await ask(c)
  assert.deepEqual(s.data().claims.map((x) => [x.uid, x.year, x.owner, isLessonsOf(x.content, 'alice')]), [[1, 'lessons-1', OWNER, true], [1, 'lessons-5', OWNER, true]])
  assert.match(await page(c), /On its way/)
  n = 25; for (const x of s.b.store.waiting()) s.b.store.done(x, { collection: 'id', number: 3, hash: '0x3' })
  const h = await page(c); assert.match(h, /Get my badge</); assert.match(h, /5 fixes that taught CKB something/); await ask(c); assert.equal(s.data().claims.length, 3)
  await s.call('/account/delete', { cookie: c, body: {} }); const again = await s.enter('ana'); s.b.store.join(link(1, 'Alice')); await ask(again)
  assert.deepEqual([s.data().claims.map((x) => x.year), s.data().gone.map((g) => g.year)], [['lessons-25'], ['lessons-1', 'lessons-5']]); s.end()
})
test('without a wallet there is nothing to ask for, and a wallet with the badge of another gets no second', async () => {
  const s = await site({ collections: IDS, taughtBy: () => SEVEN }), c = await s.enter('ana')
  const h = await (await s.call('/account', { cookie: c })).text(); assert.match(h, /Connect your wallet first/); assert.ok(!h.includes('/account/lessons'))
  await s.call('/account/lessons', { cookie: c, body: {} }); assert.deepEqual(s.data().claims, [])
  s.b.store.join(link(1, 'Alice')); s.b.store.add({ year: 'lessons-5', uid: 9, login: 'x', owner: OWNER, content: encodeLessons({ ...SEVEN, login: 'x' }, 5), number: null })
  assert.equal((await s.call('/account/lessons', { cookie: c, body: {} })).status, 400); assert.equal(s.data().claims.length, 1); s.end()
})
test('a round puts each level and the year in a collection of its own', async () => {
  const t = setup(), store = claimStore(t.dir), key = (x) => t.sorus.cols.find((c) => c.name === collectionName(x))
  for (const x of [2026, 'lessons-1', 'lessons-5']) t.sorus.cols.push({ id: collectionName(x), name: collectionName(x), organizer: ME, bound: true, badges: [] })
  // the chain of these tests issues in its first collection: here, in the one it is asked for
  t.sorus.issue = (_, id, to) => ({ async send() { const c = t.sorus.cols.find((x) => x.id === id); return { collection: id, hash: '0xabc', issued: to.map((x) => ({ owner: x.to, number: c.badges.push({ owner: x.to, content: x.content, number: c.badges.length + 1 }) })) } } })
  const awards = new Awards({ sorus: t.sorus, signer: { getRecommendedAddressObj: async () => ({ script: { hash: () => ME } }) }, describe }), go = (st) => round({ store: st, sorus: t.sorus, organizer: ME, awards, send: true, log: () => {} })
  const all = (st) => { st.add(t.claim(1, 'ana')); for (const n of [1, 5]) st.add({ ...t.claim(1, 'ana'), year: lessonsKey(n), content: encodeLessons({ ...SEVEN, login: 'ana' }, n) }) }
  all(store); await go(store); assert.equal(store.waiting().length, 0)
  assert.deepEqual([key(2026), key('lessons-1'), key('lessons-5')].map((c) => c.badges.length), [1, 1, 1]); assert.ok(isOf(key(2026).badges[0].content, 'ana')); assert.ok(isLessonsOf(key('lessons-5').badges[0].content, 'ana'))
  assert.deepEqual(store.given(1).map((c) => c.year), [2026, 'lessons-5', 'lessons-1'])
  fs.rmSync(path.join(t.dir, 'badges.json')); const lost = claimStore(t.dir); all(lost); await go(lost)
  assert.equal(t.sorus.cols.reduce((n, c) => n + c.badges.length, 0), 3, 'with the file lost, no second')
})
