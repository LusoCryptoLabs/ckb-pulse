// The year badge: a person proves a GitHub login, names the address of their CKB wallet, and the numbers of their year
// go there as a badge of Sorus (https://github.com/LusoCryptoLabs/sorus), on the CKB testnet. It stays with that wallet,
// which signs nothing and pays nothing, and can burn it.
//
// Off without all of these, and every address here answers 404:
//   PULSE_GITHUB_ID, PULSE_GITHUB_SECRET   the app that proves the login; it asks GitHub for no permission
//   PULSE_BADGES_KEY                       the organizer's own testnet key. Another key makes another collection
//   PULSE_BADGES=rehearse | send           rehearse: the pages answer, a node runs the scripts and nothing is sent
//
// What is asked for is kept in DATA_DIR/badges.json until it is on the chain, and after. The GitHub token is used once,
// to read who the person is, and given back to GitHub to cancel.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { encodeYear, isOf, yearCard } from './year-badge.mjs'
import { yearBadgePage } from './year-badge-page.mjs'

const OPENS = 8 // of January: GitHub's weekly counts are read again within seven days of the year's end
const SESSION = 30 * 60e3
const MAX = 10_000
export const collectionName = (year) => `CKB Pulse Year ${year}`
const describe = (_, year) => ({ name: collectionName(year), max: MAX, about: { kind: 'badge', url: 'https://pulse.lusocryptolabs.com/wrapped', content: 'ckb-pulse/year/1' } })
/** The year whose badge can be asked for: the last one, from 8 January. Null at other times. */
export const openYear = (year, now = Date.now()) => { const d = new Date(now); return year === d.getUTCFullYear() - 1 && now >= Date.UTC(year + 1, 0, OPENS) ? year : null }
export const opensOn = (year) => `${year + 1}-01-${String(OPENS).padStart(2, '0')}`

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y) }
const cookie = (req, name) => (String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`)) || [])[1] || ''

/** The claims, in one file written whole. */
export function claimStore(dir) {
  const file = path.join(dir, 'badges.json')
  let list = []
  if (fs.existsSync(file)) list = JSON.parse(fs.readFileSync(file, 'utf8')).claims // a file that cannot be read stops the start: it is never written over
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify({ claims: list })); fs.renameSync(file + '.tmp', file) }
  return {
    all: () => list,
    of: (year, who) => list.find((c) => c.year === year && (c.uid === who.uid || c.login.toLowerCase() === who.login.toLowerCase())) || null,
    wallet: (year, owner) => list.find((c) => c.year === year && c.owner === owner) || null,
    waiting: () => list.filter((c) => c.number == null),
    add(c) { list.push(c); save() },
    drop(c) { list = list.filter((x) => x !== c); save() },
    done(c, g) { Object.assign(c, { collection: g.collection, number: g.number, tx: g.hash }); save() },
  }
}

/** One round: what waits goes to the chain, or is only rehearsed. The chain is read first: a login that has the badge of
 *  its year there already gets no other, also with the file lost. */
export async function round({ store, sorus, signer, awards, send, log }) {
  const waiting = store.waiting()
  if (!waiting.length) return
  const me = (await signer.getRecommendedAddressObj()).script.hash()
  const mine = (await sorus.collections(me)).filter((c) => c.organizer === me)
  for (const year of new Set(waiting.map((c) => c.year))) {
    const col = mine.find((c) => c.name === collectionName(year))
    if (!col) continue
    const there = await sorus.badgesIn(col.id)
    for (const c of waiting.filter((x) => x.year === year)) {
      const his = there.find((b) => isOf(b.content, c.login))
      if (his) store.done(c, { collection: col.id, number: his.number, hash: (await sorus.history(col.id, his.number))[0]?.hash ?? null })
      else if (there.some((b) => b.owner === c.owner)) { store.drop(c); log({ year }, 'badge claim dropped: that wallet has the badge of another login') }
    }
  }
  const list = store.waiting().map((c) => ({ id: `${c.year}:${c.uid}`, kind: 'year', detail: String(c.year), owner: c.owner, content: c.content }))
  if (!list.length) return
  if (!send) { for (const w of (await awards.rehearse(list)).would) log({ name: w.name, creates: w.creates, badges: w.owners.length, fee: String(w.fee), cycles: String(w.cycles), bytes: w.bytes }, 'badges rehearsed, nothing sent'); return }
  const { done, failed } = await awards.give(list)
  for (const g of done) { const c = store.all().find((x) => `${x.year}:${x.uid}` === g.id); store.done(c, g); log({ year: c.year, number: g.number, hash: g.hash }, 'badge given') }
  for (const f of failed) log({ name: f.name, code: f.error.code, err: f.error.message }, 'badges not given, tried again in the next round')
}

const say = (o, m) => console.log('badges', m, JSON.stringify(o))

/** `yearOf(login, year)`: what the Wrapped page shows of a login, or null. */
export async function startBadges({ env = process.env, dir, yearOf, wrappedYear, offline = false, log = say, fetcher = fetch, clock = Date.now }) {
  const id = env.PULSE_GITHUB_ID, secret = env.PULSE_GITHUB_SECRET, key = env.PULSE_BADGES_KEY, mode = env.PULSE_BADGES
  if (!id || !secret || !key || !['rehearse', 'send'].includes(mode)) return null
  const send = mode === 'send', web = env.PULSE_GITHUB_WEB || 'https://github.com', api = env.PULSE_GITHUB_API || 'https://api.github.com'
  // read only here: a Pulse without badges loads none of it
  const [{ ccc }, { Sorus }, { Awards }] = await Promise.all([import('@ckb-ccc/core'), import('ckb-sorus'), import('./sorus-awards.mjs')])
  const client = new ccc.ClientPublicTestnet({ url: 'https://testnet.ckb.dev/' })
  const store = claimStore(dir), sorus = Sorus.testnet(client), signer = new ccc.SignerCkbPrivateKey(client, key)
  const awards = new Awards({ sorus, signer, describe })
  const mac = (s) => crypto.createHmac('sha256', 'pulse-badges:' + secret).update(s).digest('base64url')
  const session = (req) => {
    const [body, sig] = cookie(req, 'yb').split('.')
    if (!body || !sig || !same(sig, mac(body))) return null
    try { const s = JSON.parse(Buffer.from(body, 'base64url')); return s.exp > clock() ? s : null } catch { return null }
  }
  /** The year that is open. PULSE_BADGES_YEAR opens one by hand, to try the pages; it never does with `send`. */
  const open = () => (!send && env.PULSE_BADGES_YEAR ? Number(env.PULSE_BADGES_YEAR) : openYear(wrappedYear(clock()), clock()))
  /** What can be said of a person who proved a login: their claim, the numbers of their year, or why there are none. */
  const stand = (who, year) => {
    const claim = store.of(year, who)
    if (claim) return { claim, content: claim.content }
    const x = yearOf(who.login, year)
    if (!x) return { why: 'none' }
    if (x.ai) return { why: 'ai' }
    // a login can be given up and taken by somebody else: the account must be as old as the first commit counted for it
    if (String(who.made).slice(0, 7) > x.since) return { why: 'younger' }
    return { content: encodeYear(x) }
  }
  /** The lock hash of a testnet address, or the reason it is not one. */
  const ownerOf = async (text) => {
    const a = String(text || '').trim()
    if (/^ckb1/i.test(a)) return { why: 'mainnet' }
    if (!/^ckt1[0-9a-z]{20,300}$/i.test(a)) return { why: 'address' }
    try { return { owner: (await ccc.Address.fromString(a, client)).script.hash(), address: a } } catch { return { why: 'address' } }
  }

  async function answer(req, res, url, { base, lang }) {
    const secure = base.startsWith('https:') ? '; Secure' : '', here = `${base}/badges/github`
    const go = (to, cookies = []) => { res.writeHead(303, { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...(cookies.length ? { 'set-cookie': cookies } : {}) }); res.end() }
    const page = (status, o) => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'; form-action 'self'", 'referrer-policy': 'same-origin' })
      res.end(yearBadgePage({ lang, base, send, year: open() ?? wrappedYear(clock()), open: open() !== null, ...o }))
    }
    const year = open(), at = `${base}/badges/year?lang=${lang}`
    if (req.method === 'GET' && url.pathname === '/badges/start') {
      if (year === null) return go(at)
      const state = crypto.randomBytes(18).toString('base64url'), check = crypto.randomBytes(32).toString('base64url')
      const q = new URLSearchParams({ client_id: id, redirect_uri: here, state, allow_signup: 'false', prompt: 'select_account', code_challenge: crypto.createHash('sha256').update(check).digest('base64url'), code_challenge_method: 'S256' })
      return go(`${web}/login/oauth/authorize?${q}`, [`ybs=${state}.${check}.${lang}; Path=/badges; Max-Age=600; HttpOnly; SameSite=Lax${secure}`])
    }
    if (req.method === 'GET' && url.pathname === '/badges/github') {
      const [state, check, l] = cookie(req, 'ybs').split('.'), back = `${base}/badges/year?lang=${['en', 'pt', 'zh'].includes(l) ? l : lang}`
      const clear = `ybs=; Path=/badges; Max-Age=0; HttpOnly; SameSite=Lax${secure}`, code = url.searchParams.get('code') || ''
      if (!state || !check || !code || code.length > 200 || !same(state, url.searchParams.get('state') || '')) return go(`${back}&e=login`, [clear])
      try {
        const post = (u, method, body, headers) => fetcher(u, { method, headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'ckb-pulse', ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15e3) })
        const token = (await (await post(`${web}/login/oauth/access_token`, 'POST', { client_id: id, client_secret: secret, code, redirect_uri: here, code_verifier: check })).json()).access_token
        if (!token) throw new Error('no token')
        const r = await post(`${api}/user`, 'GET', undefined, { authorization: `Bearer ${token}` }), u = await r.json()
        // the token has done its work
        post(`${api}/applications/${id}/token`, 'DELETE', { access_token: token }, { authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') }).catch(() => {})
        if (!r.ok || !u.login || !u.id || !u.created_at) throw new Error('no user')
        const body = Buffer.from(JSON.stringify({ login: u.login, uid: u.id, made: u.created_at, exp: clock() + SESSION })).toString('base64url')
        return go(back, [clear, `yb=${body}.${mac(body)}; Path=/badges; Max-Age=${SESSION / 1000}; HttpOnly; SameSite=Lax${secure}`])
      } catch (e) { log({ err: e.message }, 'login failed'); return go(`${back}&e=login`, [clear]) }
    }
    if (url.pathname !== '/badges/year') return false
    const who = session(req)
    if (req.method === 'GET') {
      const e = url.searchParams.get('e') === 'login' ? 'login' : ''
      return page(200, year !== null && who ? { who, ...stand(who, year), e } : { e })
    }
    if (req.method !== 'POST') return false
    // the form of this page only: another site cannot send it, whatever the browser does with the cookie
    if (!same(req.headers.origin || '', new URL(base).origin)) return page(403, { e: 'login' })
    if (year === null || !who) return go(at)
    let body = ''
    for await (const c of req) { body += c; if (body.length > 2048) { res.writeHead(413); return res.end() } }
    const s = stand(who, year)
    if (s.claim || !s.content) return go(at)
    const f = new URLSearchParams(body), w = await ownerOf(f.get('address'))
    const no = (e) => page(400, { who, ...s, e, address: String(f.get('address') || '').slice(0, 300) })
    if (w.why) return no(w.why)
    // no wait from here to add(): two forms at once cannot both pass
    if (store.of(year, who)) return go(at)
    if (store.wallet(year, w.owner)) return no('wallet')
    store.add({ year, login: who.login, uid: who.uid, address: w.address, owner: w.owner, content: s.content, at: clock(), number: null })
    return go(at)
  }

  let running = false, seen = ''
  const tick = async () => {
    const now = store.waiting().map((c) => c.uid).join()
    if (running || !now || (!send && now === seen)) return
    running = true
    try { await round({ store, sorus, signer, awards, send, log }); seen = now } catch (e) { log({ err: e.message }, 'round failed') } finally { running = false }
  }
  if (!offline) setInterval(tick, 20e3).unref()
  return { open, handle: answer, store, card: yearCard }
}
