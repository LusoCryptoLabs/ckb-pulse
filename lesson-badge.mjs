// The lessons badge: whoever wrote a fix that became a public lesson. Its numbers are in the 32 bytes a Sorus badge
// carries, and the card is drawn from them alone, like the year badge (year-badge.mjs).
//
//   version(1)=2 | level (1, 5 or 25) | day u16 (days since 2020-01-01) | lessons u16 | projects u16
//   | month of the first fix | its year - 2000 | 14 zeros | sha256('github:' + login in lower case), 8 bytes   (little endian)
import { loginHash } from './year-badge.mjs'

const DAY0 = Date.UTC(2020, 0, 1)
export const LEVELS = [1, 5, 25]
/** The levels a number of lessons reaches. */
export const reached = (lessons) => LEVELS.filter((n) => lessons >= n)

/** What each login taught, from the public lessons and the author of each commit ('owner/repo@hash' -> { login, id }).
 *  A lesson counts once for a person, whatever number of its commits they wrote. */
export function teachersOf(lessons, authors, skip = () => false) {
  const by = new Map()
  for (const l of lessons) for (const s of l.sources || []) {
    const a = authors[`${s.repo}@${s.hash}`]
    if (!a?.login || skip(a.login)) continue
    const k = a.id, t = by.get(k) || by.set(k, { id: a.id, login: a.login, ids: new Set(), repos: new Set(), first: s.date }).get(k)
    t.ids.add(l.id); t.repos.add(s.repo.toLowerCase()); if (s.date < t.first) t.first = s.date
  }
  return new Map([...by].map(([k, t]) => [k, { id: t.id, login: t.login, lessons: t.ids.size, projects: t.repos.size, first: t.first }]))
}

export function encodeLessons({ login, lessons, projects, first }, level, day = Date.now()) {
  const int = (v, max, what) => { if (!Number.isInteger(v) || v < 0 || v > max) throw new Error('bad ' + what); return v }
  if (!LEVELS.includes(level) || lessons < level) throw new Error('bad level')
  const b = Buffer.alloc(32), [y, m] = String(first).split('-').map(Number)
  b[0] = 2; b[1] = level
  b.writeUInt16LE(int(Math.floor((day - DAY0) / 864e5), 65535, 'day'), 2)
  b.writeUInt16LE(int(lessons, 65535, 'lessons'), 4); b.writeUInt16LE(int(projects, 65535, 'projects'), 6)
  b[8] = int(m - 1, 11, 'month'); b[9] = int(y - 2000, 255, 'year')
  loginHash(login).copy(b, 24)
  return '0x' + b.toString('hex')
}
export function decodeLessons(content) {
  const b = Buffer.from(String(content).replace(/^0x/, ''), 'hex')
  if (b.length !== 32 || b[0] !== 2 || !LEVELS.includes(b[1])) throw new Error('not a lessons badge')
  return { level: b[1], day: new Date(DAY0 + b.readUInt16LE(2) * 864e5).toISOString().slice(0, 10), lessons: b.readUInt16LE(4), projects: b.readUInt16LE(6), month: Math.min(11, b[8]), year: 2000 + b[9], who: b.subarray(24) }
}
export const isLessonsOf = (content, login) => { try { return decodeLessons(content).who.equals(loginHash(login)) } catch { return false } }

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const EN = { kind: 'LESSONS', one: 'fix that taught CKB something', many: 'fixes that taught CKB something', lessons: 'lessons so far', projects: 'projects', first: 'first fix', until: 'until {day}', months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec' }
/** The card, from the content alone. Each fix is drawn as a change in code: the red line that went, the lines that came.
 *  Their lengths come from the login's hash. The login is printed only when it is the one the content names. */
export function lessonsCard(content, { login = '', number = 0, words = {} } = {}) {
  const d = decodeLessons(content), W = { ...EN, ...words }, M = W.months.split(' ')
  const T = (x, y, s, z, o = '') => `<text x="${x}" y="${y}" font-size="${z}" ${o}>${esc(s)}</text>`
  const mono = 'font-family="Space Mono,ui-monospace,Consolas,monospace"', mut = 'fill="#8A857B"', end = 'text-anchor="end"'
  let h = 0x811c9dc5
  for (const x of d.who) h = Math.imul(h ^ x, 0x01000193) >>> 0
  const next = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 2 ** 32 }
  // columns, rows, height of a line, the space between lines and between fixes
  const [cols, rows, line, in_, gapX, gapY] = { 1: [1, 1, 84, 16, 0, 0], 5: [1, 5, 20, 5, 0, 12], 25: [5, 5, 15, 5, 18, 23] }[d.level]
  const width = (670 - gapX * (cols - 1)) / cols, tall = line * 3 + in_ * 2
  // one fix has place for three lines, five rows for two each
  const lines = d.level === 1 ? 3 : 2, step = (d.level === 1 ? tall : line * 2 + in_) + gapY
  let art = ''
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let i = 0; i < lines; i++) {
    const w = Math.round(width * (i ? 0.55 + next() * 0.45 : 0.3 + next() * 0.45))
    art += `<rect x="${Math.round(50 + c * (width + gapX))}" y="${184 + r * step + i * (line + in_)}" width="${w}" height="${line}" rx="${Math.min(6, line / 4)}" fill="${i ? '#F4F1EB' : '#E10600'}"/>`
  }
  const name = login && isLessonsOf(content, login) ? '@' + login : '', what = d.level === 1 ? W.one : W.many
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 770 770" font-family="Archivo,Arial,Helvetica,sans-serif" fill="#F4F1EB" role="img" aria-label="${esc(`${name} ${d.level} ${what}`.trim())}"><rect width="770" height="770" rx="28" fill="#121212"/>`
    + `<text x="50" y="76" font-size="18" letter-spacing="1.6" ${mono}><tspan font-weight="700">CKB PULSE</tspan>${number ? `<tspan ${mut}> #${Number(number)}</tspan>` : ''}</text>` + T(720, 76, W.kind, 18, `${mono} font-weight="700" letter-spacing="1.6" ${end}`)
    + (name ? T(50, 140, name, name.length > 30 ? 20 : name.length > 20 ? 24 : 32, 'font-weight="700"') : '') + art
    + T(44, 590, d.level, 140, 'font-weight="900" letter-spacing="-4"') + T(d.level > 9 ? 226 : 146, 586, what, 26, mut)
    + '<rect x="50" y="626" width="670" height="1" fill="#2b2b2b"/>'
    + T(50, 680, d.lessons, 40, 'font-weight="800"') + T(50, 708, W.lessons, 18, mut)
    + T(330, 680, d.projects, 40, 'font-weight="800"') + T(330, 708, W.projects, 18, mut)
    + T(720, 680, `${M[d.month]} ${d.year}`, 40, `font-weight="800" ${end}`) + T(720, 708, W.first, 18, `${mut} ${end}`)
    + T(50, 746, W.until.replace('{day}', d.day), 15, `${mono} ${mut}`) + '</svg>'
}
