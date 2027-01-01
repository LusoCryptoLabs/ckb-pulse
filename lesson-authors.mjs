// Who wrote each commit the public lessons cite: the lessons name only the repository and the commit, and the lessons badge
// needs the person. Asked of GitHub once for each commit and kept in DATA_DIR/lesson-authors.json. A commit whose address
// is of no GitHub account, or that is gone, is asked for again after a week.
import fs from 'node:fs'
import path from 'node:path'
import { writeWhole } from './sessions.mjs'

const AGAIN = 7 * 864e5, EACH = 50
export const commitOf = (s) => `${s.repo}@${s.hash}`
const OK = /^[\w.-]+\/[\w.-]+@[0-9a-f]{7,40}$/

/** `lessons`: gives the public lessons. `of()` is { 'owner/repo@hash': { id, login } }, with only the commits known. */
export function lessonAuthors({ dir, lessons, token, offline = false, fetcher = fetch, clock = Date.now, log = console.warn }) {
  const file = path.join(dir, 'lesson-authors.json')
  let kept = {}
  try { kept = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') log('lesson authors not read:', e.message) } // it can all be asked for again
  async function ask(keys) {
    const query = `{${keys.map((k, i) => { const [repo, hash] = k.split('@'), [owner, name] = repo.split('/'); return `c${i}:repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(name)}){isPrivate object(expression:${JSON.stringify(hash)}){...on Commit{author{user{login databaseId}}}}}` }).join(' ')}}`
    const r = await fetcher('https://api.github.com/graphql', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'ckb-pulse' }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(30e3) })
    const data = r.ok ? (await r.json()).data : null
    if (!data) throw new Error(`GitHub answered ${r.status}`)
    keys.forEach((k, i) => { const c = data[`c${i}`], u = c && !c.isPrivate && c.object?.author?.user; kept[k] = u && Number.isSafeInteger(u.databaseId) ? { id: u.databaseId, login: u.login } : { at: clock() } })
  }
  let running = false
  async function look() {
    if (running) return
    running = true
    try {
      const all = new Set(lessons().flatMap((l) => (l.sources || []).map(commitOf)).filter((k) => OK.test(k)))
      const want = [...all].filter((k) => !kept[k] || (kept[k].at && clock() - kept[k].at > AGAIN))
      for (let i = 0; i < want.length; i += EACH) await ask(want.slice(i, i + EACH))
      if (want.length) writeWhole(file, JSON.stringify(kept))
    } catch (e) { log('lesson authors, tried again in an hour:', e.message) } finally { running = false }
  }
  if (!offline) { setTimeout(look, 20e3).unref(); setInterval(look, 3600e3).unref() }
  return { look, of: () => Object.fromEntries(Object.entries(kept).filter(([, a]) => a.id)) }
}
