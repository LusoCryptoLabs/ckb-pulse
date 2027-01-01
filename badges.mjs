// The account of a person, and the badges: their year, and the lessons their fixes became (lesson-badge.mjs). They prove a GitHub login, link the CKB wallet they prove is theirs, see
// what it holds, and may ask for the numbers of their year as a badge of Sorus (https://github.com/LusoCryptoLabs/sorus),
// on the CKB testnet. The badge stays with that wallet, which pays nothing and can burn it. The way
// in is always GitHub. The link is kept here and shown to nobody; the badge is public, so asking for it is a step apart.
//
// Off without all of these, and every address here answers 404:
//   PULSE_GITHUB_ID, PULSE_GITHUB_SECRET   the app that proves the login; it asks GitHub for no permission
//   PULSE_BADGES_KEY                       a testnet key that may only issue, and is replaced if it is lost
//   PULSE_BADGES_ORGANIZER                 the lock hash of the organizer, whose key is not here: it makes the collection
//                                          of a year and names the issuer (scripts/badges-setup.mjs)
//   PULSE_BADGES=rehearse | send           rehearse: the pages answer, a node runs the scripts and nothing is sent
// The lessons badges are offered once their collections are in COLLECTIONS; PULSE_BADGES_LESSONS=1 offers them before
// that, to try the pages, and never does with `send`.
//
// Links and claims are kept in DATA_DIR/badges.json, the sessions in DATA_DIR/sessions.json (sessions.mjs). A person is
// their GitHub number, never the login, which can change hands. The GitHub token is used once, to read who the person is,
// and given back to GitHub to cancel. No page seen by others, and no count of visits, knows who is in.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { encodeYear, isOf as isYearOf } from './year-badge.mjs'
import { LEVELS, reached, encodeLessons, isLessonsOf } from './lesson-badge.mjs'
import { accountPage } from './account-page.mjs'
import { sessionStore, writeWhole, networkOf, limiter, LONGEST } from './sessions.mjs'
import { balances } from './balance.mjs'
import { policy } from './csp.mjs'
import { weeksOf } from './wrapped.mjs'
import { proofs, template, TESTNET, PROOF_AGE } from './wallet-proof.mjs'

const OPENS = 8 // of January: GitHub's weekly counts are read again within seven days of the year's end
const RECENT = 10 * 60e3 // linking a wallet and deleting the data ask for a GitHub login this recent
const MAX = 10_000
/** What a badge is for: a year (2026), or a level of lessons ('lessons-5'). The claims keep it in `year`. */
export const lessonsKey = (level) => `lessons-${level}`
export const levelOf = (key) => LEVELS.find((n) => lessonsKey(n) === key) ?? null
const isOf = (key, content, login) => (levelOf(key) ? isLessonsOf : isYearOf)(content, login)
/** The collection of each, by its id. Nothing is given in one that is not here: the setup prints the id. */
export const COLLECTIONS = {
  2026: '0x41d27482eb2598b9e25769a51c8dc172812149c5ebf57d3789965a530c3eeec3',
  'lessons-1': '0xafe16f6b8f3d8bbb0834c5ecdc66f7495174a8bd65938b0ffc3bfd32fc5d61fe',
  'lessons-5': '0xf2544227dce44c2dc5ffb645defeb7fb2aa169525b6eff076ceb354ad25051b4',
  'lessons-25': '0x484bea294be2747dac0e330d9a2490533c11c730e6923f520a01a4cd7300a97f',
}
export const collectionName = (key) => (levelOf(key) ? `CKB Pulse Lessons ${levelOf(key)}` : `CKB Pulse Year ${key}`)
export const describe = (_, key) => ({ name: collectionName(key), max: MAX, about: levelOf(key) ? { kind: 'badge', url: 'https://pulse.lusocryptolabs.com/learned', content: 'ckb-pulse/lessons/1' } : { kind: 'badge', url: 'https://pulse.lusocryptolabs.com/wrapped', content: 'ckb-pulse/year/1' } })
/** The year whose badge can be asked for: the last one, from 8 January. Null at other times. */
export const openYear = (year, now = Date.now()) => { const d = new Date(now); return year === d.getUTCFullYear() - 1 && now >= Date.UTC(year + 1, 0, OPENS) ? year : null }
export const opensOn = (year) => `${year + 1}-01-${String(OPENS).padStart(2, '0')}`

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y) }
const cookie = (req, name) => (String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`)) || [])[1] || ''

/** The links and the claims, in one file written whole. A link: { uid, login, made, owner, address, at }. `gone` keeps, of
 *  who deleted their data, a code made with a key kept here from the GitHub number and the year, and the badge number: it is
 *  what stops a second badge. */
export function claimStore(dir) {
  const file = path.join(dir, 'badges.json'), keyFile = path.join(dir, 'account.key')
  let list = [], links = [], gone = []
  if (fs.existsSync(file)) ({ claims: list, links = [], gone = [] } = JSON.parse(fs.readFileSync(file, 'utf8'))) // a file that cannot be read stops the start: it is never written over
  if (!fs.existsSync(keyFile)) { if (gone.length) throw new Error('account.key is missing'); writeWhole(keyFile, crypto.randomBytes(32).toString('hex')) }
  const key = fs.readFileSync(keyFile, 'utf8'), code = (uid, year) => crypto.createHmac('sha256', key).update(`${uid}:${year}`).digest('hex')
  const save = () => writeWhole(file, JSON.stringify({ claims: list, links, gone }))
  // what was asked for stays until the round that carries it is over, and is then left as the person wanted
  const settle = (c) => {
    if (c.after === 'erase') { list = list.filter((x) => x !== c); if (c.number != null) gone.push({ code: code(c.uid, c.year), year: c.year, number: c.number }) }
    else if (c.number == null) list = list.filter((x) => x !== c)
    else { c.owner = c.address = null; delete c.after }
  }
  const leave = (uid, after, held) => { for (const c of list.filter((x) => x.uid === uid)) { c.after = after; if (c.number != null || !held) settle(c) } }
  return {
    all: () => list,
    of: (year, who) => list.find((c) => c.year === year && c.uid === who.uid && c.after !== 'erase') || null,
    given: (uid) => list.filter((c) => c.uid === uid && c.number != null && c.after !== 'erase').sort((a, b) => !!levelOf(a.year) - !!levelOf(b.year) || (levelOf(b.year) ?? b.year) - (levelOf(a.year) ?? a.year)),
    had: (year, uid) => gone.some((g) => g.year === year && g.code === code(uid, year)) || list.some((c) => c.year === year && c.uid === uid && c.after === 'erase'),
    /** Whether this badge is known to be of somebody else. */
    ofAnother: (year, number, uid) => list.some((c) => c.year === year && c.number === number && c.uid !== uid) || gone.some((g) => g.year === year && g.number === number && g.code !== code(uid, year)),
    wallet: (year, owner) => list.find((c) => c.year === year && c.owner === owner) || null,
    waiting: () => list.filter((c) => c.number == null),
    add(c) { list.push(c); save() },
    drop(c) { list = list.filter((x) => x !== c); save() },
    link: (uid) => links.find((l) => l.uid === uid) || null,
    linkOf: (owner) => links.find((l) => l.owner === owner) || null,
    join(l) { links = [...links.filter((x) => x.uid !== l.uid), l]; save() },
    /** `held`: a round is sending now. A badge asked for and not sent yet is not sent. */
    unlink(uid, held = false) { links = links.filter((x) => x.uid !== uid); leave(uid, 'unlink', held); save() },
    erase(uid, held = false) { links = links.filter((x) => x.uid !== uid); leave(uid, 'erase', held); save() },
    settle() { const left = list.filter((c) => c.after); if (left.length) { left.forEach(settle); save() } },
    done(c, g) { Object.assign(c, { collection: g.collection, number: g.number, tx: g.hash }); save() },
  }
}

/** One round: what waits goes to the chain, or is only rehearsed. The chain is read first: a login that has the badge of
 *  its year there already gets no other, also with the file lost. */
export async function round({ store, sorus, organizer, awards, send, log, ids = null }) {
  const waiting = store.waiting()
  if (!waiting.length) return
  const mine = (await sorus.collections(organizer)).filter((c) => c.organizer === organizer)
  for (const year of new Set(waiting.map((c) => c.year))) {
    const col = mine.find((c) => (ids ? c.id === ids[year] : c.name === collectionName(year)))
    if (!col) continue
    const there = await sorus.badgesIn(col.id)
    for (const c of waiting.filter((x) => x.year === year)) {
      const his = there.find((b) => isOf(year, b.content, c.login))
      if (his && store.ofAnother(year, his.number, c.uid)) { store.drop(c); log({ year }, 'badge claim dropped: that login was of another account') }
      else if (his) store.done(c, { collection: col.id, number: his.number, hash: (await sorus.history(col.id, his.number))[0]?.hash ?? null })
      else if (there.some((b) => b.owner === c.owner)) { store.drop(c); log({ year }, 'badge claim dropped: that wallet has the badge of another login') }
    }
  }
  const list = store.waiting().map((c) => ({ id: `${c.year}:${c.uid}`, kind: levelOf(c.year) ? 'lessons' : 'year', detail: String(c.year), owner: c.owner, content: c.content }))
  if (!list.length) return
  if (!send) { for (const w of (await awards.rehearse(list)).would) log({ name: w.name, creates: w.creates, badges: w.owners.length, fee: String(w.fee), cycles: String(w.cycles), bytes: w.bytes }, 'badges rehearsed, nothing sent'); return }
  const { done, failed } = await awards.give(list)
  for (const g of done) { const c = store.all().find((x) => `${x.year}:${x.uid}` === g.id); store.done(c, g); log({ year: c.year, number: g.number, hash: g.hash }, 'badge given') }
  for (const f of failed) log({ name: f.name, code: f.error.code, err: f.error.message }, 'badges not given, tried again in the next round')
}

const say = (o, m) => console.log('badges', m, JSON.stringify(o))

/** `yearOf(login, year)`: what the Wrapped page shows of a login, or null. `taughtBy(uid)`: what the GitHub account of that
 *  number taught, { lessons, projects, first }, or null. */
export async function startBadges({ env = process.env, dir, yearOf, wrappedYear, taughtBy = () => null, collections = COLLECTIONS, offline = false, log = say, fetcher = fetch, clock = Date.now, ipOf = () => '', build = '', prover = proofs() }) {
  const id = env.PULSE_GITHUB_ID, secret = env.PULSE_GITHUB_SECRET, key = env.PULSE_BADGES_KEY, mode = env.PULSE_BADGES, organizer = String(env.PULSE_BADGES_ORGANIZER || '').toLowerCase()
  if (!id || !secret || !key || !/^0x[0-9a-f]{64}$/.test(organizer) || !['rehearse', 'send'].includes(mode)) return null
  const send = mode === 'send', web = env.PULSE_GITHUB_WEB || 'https://github.com', api = env.PULSE_GITHUB_API || 'https://api.github.com'
  // read only here: a Pulse without badges loads none of it
  const [{ ccc }, { Sorus }, { Awards }] = await Promise.all([import('@ckb-ccc/core'), import('ckb-sorus'), import('./sorus-awards.mjs')])
  const client = new ccc.ClientPublicTestnet({ url: 'https://testnet.ckb.dev/' })
  const store = claimStore(dir), sorus = Sorus.testnet(client), signer = new ccc.SignerCkbPrivateKey(client, key)
  const awards = new Awards({ sorus, signer, describe: (k, y) => ({ ...describe(k, y), id: collections[y] ?? 'none' }), organizer })
  const sessions = sessionStore(dir, clock), money = balances({ client: new ccc.ClientPublicTestnet({ url: 'https://testnet.ckb.dev/', fallbacks: [] }), clock })
  /** The year that is open. PULSE_BADGES_YEAR opens one by hand, to try the pages; it never does with `send`. */
  const open = () => (!send && env.PULSE_BADGES_YEAR ? Number(env.PULSE_BADGES_YEAR) : openYear(wrappedYear(clock()), clock()))
  const teaching = LEVELS.every((n) => collections[lessonsKey(n)]) || (!send && env.PULSE_BADGES_LESSONS === '1')
  /** What a person taught and the badges of it: those that can be asked for now, and those on their way. The account is known
   *  by its number, so a login that changed hands brings nothing. Null while these badges are not offered. */
  const taught = (who) => {
    if (!teaching) return null
    const x = taughtBy(who.uid), levels = reached(x?.lessons ?? 0)
    return {
      lessons: x?.lessons ?? 0, next: LEVELS.find((n) => n > (x?.lessons ?? 0)) ?? null,
      waiting: LEVELS.map((n) => store.of(lessonsKey(n), who)).filter((c) => c && c.number == null),
      can: levels.filter((n) => !store.of(lessonsKey(n), who) && !store.had(lessonsKey(n), who.uid)).map((n) => ({ key: lessonsKey(n), content: encodeLessons({ ...x, login: who.login }, n, clock()) })),
    }
  }
  /** What can be said of a person who proved a login: their claim, the numbers of their year, or why there are none. */
  const stand = (who, year) => {
    const claim = store.of(year, who)
    if (claim) return { claim, content: claim.content }
    if (store.had(year, who.uid)) return { why: 'had' }
    const x = yearOf(who.login, year)
    if (!x) return { why: 'none' }
    if (x.ai) return { why: 'ai' }
    // a login can be given up and taken by somebody else: the account must be as old as the first commit counted for it
    if (String(who.made).slice(0, 7) > x.since) return { why: 'younger' }
    const now = clock()
    return { content: now < Date.UTC(year + 1, 0, 1) ? encodeYear(x, { day: now, weeksOf: weeksOf(year, now) }) : encodeYear(x) }
  }
  /** The lock hash of a testnet address, or the reason it is not one. */
  const ownerOf = async (text) => {
    const a = String(text || '').trim()
    if (/^ckb1/i.test(a)) return { why: 'mainnet' }
    if (!/^ckt1[0-9a-z]{20,300}$/i.test(a)) return { why: 'address' }
    try { const { script } = await ccc.Address.fromString(a, client); return { lock: script, owner: script.hash(), address: a } } catch { return { why: 'address' } }
  }

  const starts = limiter({ each: 20, all: 600, clock }), backs = limiter({ each: 20, all: 600, clock }), acts = limiter({ each: 60, all: 1200, clock }), reads = limiter({ each: 40, all: 600, clock })
  const from = (req) => networkOf(ipOf(req))
  const recent = (s) => !!s && clock() - s.githubAt < RECENT
  // where a login may lead back to, and nothing else
  const BACK = { '': '', link: '#wallet-card', delete: '&open=delete#data' }

  async function answer(req, res, url, { base, lang }) {
    const secure = base.startsWith('https:'), here = `${base}/badges/github`, account = `${base}/account?lang=${lang}`
    // __Host-: only this host can have set it, over https and for every path
    const IN = secure ? '__Host-pulse' : 'pulse', LOGIN = secure ? '__Host-pulse-login' : 'pulse-login'
    const set = (name, value, age) => `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`
    const go = (to, cookies = []) => { res.writeHead(303, { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...(cookies.length ? { 'set-cookie': cookies } : {}) }); res.end() }
    const token = cookie(req, IN), s = sessions.get(token), out = set(IN, '', 0)
    /** A new token at every login; the session this browser had ends. */
    const enter = (who) => { if (s) sessions.end(s); return set(IN, sessions.open(who), LONGEST / 1000) }
    const page = (status, o = {}) => {
      const season = open(), year = season ?? wrappedYear(clock())
      const html = accountPage({ lang, base, send, build, year, open: season !== null, s, recent: recent(s), until: s ? sessions.ends(s) : 0, linked: s && store.link(s.uid), given: s ? store.given(s.uid) : [], taught: s && taught(s), ...(s ? stand(s, year) : {}), ...o })
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'content-security-policy': policy(html, { wallets: true }), 'referrer-policy': 'same-origin', ...(token && !s ? { 'set-cookie': out } : {}) })
      res.end(html)
    }

    if (req.method === 'GET' && url.pathname === '/badges/year') return go(account, [`yb=; Path=/badges; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`]) // its address until 2026-12-30, and its cookie
    if (req.method === 'GET' && url.pathname === '/account') {
      const e = url.searchParams.get('e')
      return page(200, { e: ['login', 'busy', 'deleted'].includes(e) ? e : token && !s ? 'ended' : '', opened: url.searchParams.get('open') === 'delete' })
    }
    if (req.method === 'GET' && url.pathname === '/account/balance') {
      const say = (status, o) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(o)) }
      const l = s && store.link(s.uid)
      if (!l) return say(401, { error: 'login' })
      if (reads(String(s.uid))) return say(429, { error: 'busy' })
      try { const { free, at } = await money.of((await ccc.Address.fromString(l.address, client)).script); return say(200, { free, at }) } catch { log({}, 'a balance could not be read'); return say(503, { error: 'down' }) }
    }
    if (req.method === 'GET' && url.pathname === '/badges/start') {
      if (starts(from(req))) return go(`${account}&e=busy`)
      const state = crypto.randomBytes(18).toString('base64url'), check = crypto.randomBytes(32).toString('base64url'), to = Object.hasOwn(BACK, url.searchParams.get('to') || '') ? url.searchParams.get('to') || '' : ''
      const q = new URLSearchParams({ client_id: id, redirect_uri: here, state, allow_signup: 'false', prompt: 'select_account', code_challenge: crypto.createHash('sha256').update(check).digest('base64url'), code_challenge_method: 'S256' })
      return go(`${web}/login/oauth/authorize?${q}`, [set(LOGIN, `${state}.${check}.${lang}.${to}`, 600)])
    }
    if (req.method === 'GET' && url.pathname === '/badges/github') {
      const [state, check, l, to] = cookie(req, LOGIN).split('.'), back = `${base}/account?lang=${['en', 'pt', 'zh'].includes(l) ? l : lang}`
      const clear = set(LOGIN, '', 0), code = url.searchParams.get('code') || ''
      if (!state || !check || !code || code.length > 200 || !same(state, url.searchParams.get('state') || '')) return go(`${back}&e=login`, [clear])
      if (backs(from(req))) return go(`${back}&e=busy`, [clear])
      try {
        const post = (u, method, body, headers) => fetcher(u, { method, headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'ckb-pulse', ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15e3) })
        const pass = (await (await post(`${web}/login/oauth/access_token`, 'POST', { client_id: id, client_secret: secret, code, redirect_uri: here, code_verifier: check })).json()).access_token
        if (!pass) throw new Error('no token')
        const r = await post(`${api}/user`, 'GET', undefined, { authorization: `Bearer ${pass}` }), u = await r.json()
        // the token has done its work
        post(`${api}/applications/${id}/token`, 'DELETE', { access_token: pass }, { authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') }).catch(() => {})
        if (!r.ok || !u.login || !Number.isSafeInteger(u.id) || !u.created_at) throw new Error('no user')
        const l = store.link(u.id)
        if (l && l.login !== u.login) store.join({ ...l, login: u.login }) // a login can change; the number does not
        return go(back + (BACK[to] ?? ''), [clear, enter({ uid: u.id, login: u.login, made: u.created_at })])
      } catch (e) { log({ err: e.message }, 'login failed'); return go(`${back}&e=login`, [clear]) }
    }
    if (req.method !== 'POST') return false
    if (url.pathname === '/badges/ask' || url.pathname === '/badges/prove') return walletStep(req, res, url, { base, lang, s })
    const act = url.pathname.match(/^\/account\/(out|out-all|unlink|delete|badge|lessons)$/)?.[1]
    if (!act) return false
    // the forms of this page only: another site cannot send them, whatever the browser does with the cookie
    if (!same(req.headers.origin || '', new URL(base).origin)) return page(403)
    if (acts(from(req))) return go(`${account}&e=busy`)
    if (act === 'out') { if (s) sessions.end(s); return go(account, [out]) }
    if (!s) return go(account)
    const linked = store.link(s.uid)
    if (act === 'out-all') { sessions.endAll(s.uid); return go(account, [out]) }
    if (act === 'unlink') { store.unlink(s.uid, sending); if (linked) money.forget(linked.owner); sessions.endAll(s.uid, s); return go(account) }
    if (act === 'delete') {
      if (!recent(s)) return go(`${base}/badges/start?lang=${lang}&to=delete`)
      store.erase(s.uid, sending); if (linked) money.forget(linked.owner); sessions.endAll(s.uid)
      return go(`${account}&e=deleted`, [out])
    }
    if (act === 'lessons') {
      const list = linked ? taught(s)?.can ?? [] : []
      if (!list.length) return go(account)
      if (list.some((x) => store.wallet(x.key, linked.owner))) return page(400, { e: 'taken' })
      for (const x of list) store.add({ year: x.key, login: s.login, uid: s.uid, address: linked.address, owner: linked.owner, content: x.content, at: clock(), number: null })
      return go(`${account}#lessons`)
    }
    const year = open()
    if (year === null) return go(account)
    const x = stand(s, year)
    if (x.claim || !x.content || !linked) return go(account)
    if (store.wallet(year, linked.owner)) return page(400, { e: 'taken' })
    store.add({ year, login: s.login, uid: s.uid, address: linked.address, owner: linked.owner, content: x.content, at: clock(), number: null })
    return go(`${account}#badge`)
  }

  // the two steps of a wallet, for who is in: /badges/ask gives what to sign, /badges/prove judges it and joins the wallet
  // to the GitHub account of this session. That a wallet is of another account is said only to who proved it is theirs
  const asked = new Map(), often = limiter({ each: 30, all: 600, clock })
  async function walletStep(req, res, url, { base, lang, s }) {
    const out = (status, o, h = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(o)) }
    if (!same(req.headers.origin || '', new URL(base).origin)) return out(403, { error: 'origin' })
    if (often(from(req)) || (s && often(`uid:${s.uid}`))) return out(429, { error: 'busy' }, { 'retry-after': '60' })
    let text = ''
    for await (const c of req) { text += c; if (text.length > 200_000) return out(413, { error: 'proof' }) }
    let j = null
    try { j = JSON.parse(text) } catch {}
    if (!j || typeof j !== 'object') return out(400, { error: 'proof' })
    const domain = new URL(base).host
    if (url.pathname === '/badges/ask') {
      if (!recent(s)) return out(401, { error: 'again' })
      const w = await ownerOf(j.address)
      if (w.why) return out(400, { error: w.why })
      const { message } = await import('ckb-ward/wallet')
      const nonce = crypto.randomBytes(16).toString('hex'), account = `github:${s.login}`
      const words = message({ domain, account, lock: w.lock, chain: TESTNET, issuedAt: new Date(clock()), nonce })
      let t
      try { t = await template({ ccc, client, dir, lock: w.lock, message: words }) } catch { log({}, 'proof not prepared'); return out(503, { error: 'busy' }) }
      for (const [k, v] of asked) if (clock() - v.at > PROOF_AGE * 1000) asked.delete(k)
      if (asked.size > 5000) asked.delete(asked.keys().next().value)
      asked.set(nonce, { ...w, by: s.h, at: clock(), expect: { message: words, domain, account, nonce, chain: TESTNET, maxAgeSeconds: PROOF_AGE } })
      return out(200, { nonce, ready: t.ready, tx: JSON.parse(t.tx.stringify()) })
    }
    if (prover.busy()) return out(503, { error: 'busy' })
    const a = asked.get(String(j.nonce))
    asked.delete(String(j.nonce)) // once, whatever comes of it
    if (!a || !j.tx || clock() - a.at > PROOF_AGE * 1000 || s?.h !== a.by) return out(400, { error: 'proof' })
    let r
    try { r = await prover.verify({ lock: { codeHash: a.lock.codeHash, hashType: a.lock.hashType, args: a.lock.args }, tx: j.tx, expect: a.expect }) } catch { log({}, 'proof not judged'); return out(503, { error: 'busy' }) }
    if (!r.ok) { log({}, 'proof refused'); return out(400, { error: 'proof' }) }
    // read again: the judging took time, and the session may have ended
    const has = store.linkOf(a.owner)
    if (!sessions.has(s)) return out(401, { error: 'again' })
    if (has && has.uid !== s.uid) return out(409, { error: 'taken' })
    const old = store.link(s.uid)
    if (old && old.owner !== a.owner) { store.unlink(s.uid, sending); money.forget(old.owner) }
    store.join({ uid: s.uid, login: s.login, made: s.made, owner: a.owner, address: a.address, at: clock() })
    sessions.endAll(s.uid, s)
    return out(200, { to: `${base}/account?lang=${lang}` })
  }

  let running = false, sending = false, seen = ''
  const tick = async () => {
    const now = store.waiting().map((c) => `${c.year}:${c.uid}`).join()
    if (running || !now || (!send && now === seen)) return
    running = true; sending = send
    try { await round({ store, sorus, organizer, awards, send, log, ids: collections }); seen = now } catch (e) { log({ err: e.message }, 'round failed') } finally { running = sending = false; store.settle() }
  }
  if (!offline) setInterval(tick, 20e3).unref()
  return { open, handle: answer, store, sessions }
}
