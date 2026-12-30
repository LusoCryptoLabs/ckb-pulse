// Who is in: a list kept here, so a session can be ended. The browser holds 32 random bytes, and the file only their hash.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const DAY = 864e5
export const UNUSED = 7 * DAY, LONGEST = 30 * DAY
const EACH = 20 // sessions of one person; the oldest leaves
const hash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex')

/** Written whole, and readable by this process only. */
export function writeWhole(file, text) { fs.writeFileSync(file + '.tmp', text, { mode: 0o600 }); fs.renameSync(file + '.tmp', file) }

/** A session: { h, uid, login, made, via: 'github' | 'wallet', start, seen, githubAt }. */
export function sessionStore(dir, clock = Date.now) {
  const file = path.join(dir, 'sessions.json')
  let list = []
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {} // lost, everyone enters again
  const live = (s) => clock() - s.seen < UNUSED && clock() - s.start < LONGEST
  const save = () => { list = list.filter(live); writeWhole(file, JSON.stringify(list)) }
  return {
    get(token) {
      const s = token && list.find((x) => x.h === hash(token))
      if (!s || !live(s)) return null
      if (clock() - s.seen > 3600e3) { s.seen = clock(); save() }
      return s
    },
    /** Gives the token for the browser. */
    open({ uid, login, made, via }) {
      const token = crypto.randomBytes(32).toString('base64url'), now = clock()
      const mine = list.filter((x) => x.uid === uid).sort((a, b) => a.seen - b.seen)
      if (mine.length >= EACH) { const out = new Set(mine.slice(0, mine.length - EACH + 1)); list = list.filter((x) => !out.has(x)) }
      list.push({ h: hash(token), uid, login, made, via, start: now, seen: now, githubAt: via === 'github' ? now : 0 }); save()
      return token
    },
    has: (s) => !!s && list.includes(s) && live(s),
    end(s) { list = list.filter((x) => x !== s); save() },
    /** Every session of a person, or every one but `keep`. */
    endAll(uid, keep = null) { list = list.filter((x) => x.uid !== uid || x === keep); save() },
    ends: (s) => Math.min(s.seen + UNUSED, s.start + LONGEST),
    count: (uid) => list.filter((x) => x.uid === uid && live(x)).length,
  }
}

/** One network, whatever address of it is used: an IPv4 address, or the first 64 bits of an IPv6 one. */
export function networkOf(ip) {
  const s = String(ip || ''), v4 = s.match(/^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i)
  if (v4) return v4[1]
  if (!s.includes(':')) return s
  const [a, b = ''] = s.split('%')[0].toLowerCase().split('::'), left = a ? a.split(':') : [], right = b ? b.split(':') : []
  const all = s.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}
/** `over(key)`: true once a key passes `each` in a minute, or all of them together pass `all`. */
export function limiter({ each, all, clock = Date.now, most = 20_000 }) {
  const seen = new Map(), total = { t: 0, n: 0 }
  const up = (c, now) => { if (now - c.t > 60e3) { c.t = now; c.n = 0 } return ++c.n }
  return (key) => {
    const now = clock(), c = seen.get(key) || { t: now, n: 0 }
    seen.delete(key); seen.set(key, c) // the one unseen for longest leaves first
    if (seen.size > most) seen.delete(seen.keys().next().value)
    if (up(c, now) > each) return true // what is refused here does not use up the room of the others
    return up(total, now) > all
  }
}
