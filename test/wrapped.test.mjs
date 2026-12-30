// Wrapped: a person's year and the ecosystem's year from the weekly history, the page for a login someone asks for (and
// only then), and the place among others that leaves AI accounts out.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.GITHUB_TOKEN ||= 'test'
const { loadHistory, personYear, ecosystemYear } = await import('../history.mjs')
const { wrappedOf, wrappedYear, wrappedPage, wrappedHome, LOGIN } = await import('../wrapped.mjs')

const week = (d) => Math.floor(Date.parse(d) / 1000)
const YEAR = new Date().getUTCFullYear()
const at = (md) => week(`${YEAR}-${md}T00:00:00Z`)
const HISTORY = { repos: {
  'a/one': { at: Date.now(), rows: [[at('01-07'), 'Alice', 5], [at('03-04'), 'Alice', 7], [at('03-04'), 'bob', 1], [week(`${YEAR - 1}-06-03T00:00:00Z`), 'bob', 4], [at('02-04'), 'dependabot[bot]', 50]] },
  'b/two': { at: Date.now(), rows: [[at('03-11'), 'Alice', 2], [at('05-06'), 'carol', 30], [at('05-06'), 'Hanssen0-Alter-Ego', 90]] },
} }
const write = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-')); fs.writeFileSync(path.join(dir, 'history.json'), JSON.stringify(HISTORY)); return dir }

test('a person\'s year: commits, weeks, months, projects, first month, place', () => {
  loadHistory(write())
  const p = personYear('alice', YEAR)
  assert.equal(p.login, 'Alice'); assert.equal(p.commits, 14); assert.equal(p.weeks, 3)
  assert.equal(p.months[0], 5); assert.equal(p.months[2], 9)
  assert.deepEqual(p.repos.map((r) => [r.name, r.commits]), [['a/one', 12], ['b/two', 2]])
  assert.equal(p.since, `${YEAR}-01`)
  // carol 30 and the AI account 90 are ahead; automation is never anyone
  assert.equal(p.rank, 3); assert.equal(p.people, 4)
  assert.equal(personYear('dependabot[bot]', YEAR), null)
  assert.equal(personYear('nobody', YEAR), null)
  // a year with no commit by the person
  assert.equal(personYear('alice', YEAR - 1), null)
  assert.equal(personYear('bob', YEAR).since, `${YEAR - 1}-06`)
})

test('an AI account is left out of the places of others', () => {
  loadHistory(write())
  const skip = (l) => l.toLowerCase() === 'hanssen0-alter-ego'
  const p = personYear('alice', YEAR, skip)
  assert.equal(p.rank, 2); assert.equal(p.people, 3)
})

test('the ecosystem year counts people, newcomers, commits and people per month', () => {
  loadHistory(write())
  const e = ecosystemYear(YEAR)
  assert.equal(e.people, 4); assert.equal(e.commits, 135); assert.equal(e.repos, 2)
  // bob committed the year before, so he is not new
  assert.equal(e.fresh, 3)
  assert.equal(e.devs[2], 2); assert.equal(e.devs[4], 2)
})

test('wrappedOf: libraries of the projects, lessons from them, marks of the year, top share only in the upper half', () => {
  const py = { login: 'Alice', commits: 14, weeks: 3, months: [5, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0], repos: [{ name: 'a/one', commits: 12 }, { name: 'b/two', commits: 2 }], since: `${YEAR}-01`, rank: 3, people: 40 }
  const impact = { libs: { ccc: [{ repo: 'a/one' }, { repo: 'z/other' }], 'ckb-std': [{ repo: 'z/other' }] } }
  const libs = [{ id: 'ccc', name: 'CCC' }, { id: 'ckb-std', name: 'ckb-std' }]
  const lessons = [{ sources: [{ repo: 'A/One' }] }, { sources: [{ repo: 'z/other' }] }]
  const marks = [{ id: 'merged', date: `${YEAR}-03-02` }, { id: 'since', date: `${YEAR - 1}-06-01` }]
  const x = wrappedOf({ year: YEAR, py, impact, libs, lessons, marks })
  assert.deepEqual(x.libs.map((l) => l.name), ['CCC'])
  assert.equal(x.lessons, 1)
  assert.deepEqual(x.marks.map((m) => m.id), ['merged'])
  assert.equal(x.best, 2); assert.equal(x.arrived, true); assert.equal(x.top, 8)
  assert.equal(wrappedOf({ year: YEAR, py: { ...py, rank: 30 } }).top, null)
  assert.equal(wrappedOf({ year: YEAR, py: null }), null)
})

test('the year shown: this year, and last year until the end of January', () => {
  assert.equal(wrappedYear(Date.parse('2027-01-10T12:00:00Z')), 2026)
  assert.equal(wrappedYear(Date.parse('2027-01-31T23:00:00Z')), 2026)
  assert.equal(wrappedYear(Date.parse('2027-02-01T00:00:00Z')), 2027)
  assert.equal(wrappedYear(Date.parse('2026-12-01T00:00:00Z')), 2026)
})

test('logins: GitHub spelling only', () => {
  for (const ok of ['a', 'Alice', 'a-b', 'x'.repeat(39)]) assert.ok(LOGIN.test(ok), ok)
  for (const bad of ['', '-a', 'a-', 'a--b', 'a_b', 'x'.repeat(40), '../x', 'a b', '<s>']) assert.ok(!LOGIN.test(bad), bad)
})

test('the pages say noindex and escape what they show', () => {
  const eco = { year: YEAR, people: 4, fresh: 3, commits: 135, repos: 2, devs: new Array(12).fill(1), monthly: new Array(12).fill(1) }
  const x = wrappedOf({ year: YEAR, py: { login: 'Alice', commits: 14, weeks: 3, months: new Array(12).fill(1), repos: [{ name: 'a/<b>', commits: 1 }], since: `${YEAR}-01`, rank: 1, people: 4 } })
  for (const lang of ['en', 'pt', 'zh']) {
    const h = wrappedPage({ lang, base: 'https://p', url: 'https://p/wrapped/Alice', x, eco })
    assert.match(h, /<meta name="robots" content="noindex">/)
    assert.ok(h.includes('&lt;b&gt;'), 'repo name escaped'); assert.ok(!h.includes('><b></a>'))
    assert.match(h, /og:image" content="https:\/\/p\/og\/wrapped\.png\?login=Alice/)
  }
  const home = wrappedHome({ lang: 'en', base: 'https://p', url: 'https://p/wrapped', eco, asked: '<x>' })
  assert.match(home, /noindex/); assert.ok(!home.includes('@<x>'))
})

// the routes, on a server with this history
let child, port, dir
before(async () => {
  dir = write()
  port = await new Promise((r) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)) }) })
  child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, PULSE_OFFLINE: '1', GITHUB_TOKEN: 'offline' }, stdio: 'ignore' })
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return } catch {} await new Promise((r) => setTimeout(r, 100)) }
  throw new Error('server did not start')
})
after(() => { child?.kill(); fs.rmSync(dir, { recursive: true, force: true }) })
const get = (p) => fetch(`http://127.0.0.1:${port}${p}`, { redirect: 'manual' })

test('routes: the form, a person, the spelling GitHub uses, an unknown login, the card', async () => {
  const home = await get('/wrapped?lang=en'); assert.equal(home.status, 200); assert.match(await home.text(), /Your \d{4} on CKB/)
  const go = await get('/wrapped?login=%40alice&lang=pt'); assert.equal(go.status, 302); assert.equal(go.headers.get('location'), '/wrapped/alice?lang=pt')
  const low = await get('/wrapped/alice'); assert.equal(low.status, 301); assert.equal(low.headers.get('location'), '/wrapped/Alice')
  const page = await get('/wrapped/Alice?lang=en'); assert.equal(page.status, 200)
  const h = await page.text(); assert.match(h, /noindex/); assert.match(h, />14</); assert.match(h, /Active in 3 of \d+ weeks/)
  const none = await get('/wrapped/nobody'); assert.equal(none.status, 404); assert.match(await none.text(), /No commits by @nobody/)
  const bad = await get('/wrapped/%3Cx%3E'); assert.equal(bad.status, 404)
  const png = await get('/og/wrapped.png?login=Alice&lang=en'); assert.equal(png.status, 200); assert.equal(png.headers.get('content-type'), 'image/png')
  const eco = await get('/og/wrapped.png?lang=zh'); assert.equal(eco.status, 200)
  const sm = await (await get('/sitemap.xml')).text(); assert.ok(!sm.includes('/wrapped'), 'never in the sitemap')
})
