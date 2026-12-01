// The pulse: reads GitHub, turns events into simple lines, keeps the last days, and tells listeners about new ones.
import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { gh, once, limits } from './github.mjs'
import { KIND_FAMILY } from './public/words.js'
import { momentum } from './momentum.mjs'
import { loadAwards, scanAwards, earnedBy } from './awards.mjs'
import { loadHistory, refreshHistory, trends, repoMonths, historyNames, forgetRepos, rhythm, personHistory, peopleMonths } from './history.mjs'
import { loadOnchain, refreshOnchain, onchainOf, onchainRepos } from './onchain.mjs'
import { ORGS, USERS, CODE_SEARCHES, SOURCE_SEARCHES, TOPIC_SEARCHES, TAGS, POLL, BLOCKED, FUNDED, AI_ACCOUNTS, AI_BIO, OPERATORS, VET_TOPICS, VET_TEXT, VET, CKB_CONTEXT, CKB_NOT, TEXT_SEARCHES, README_CKB, isNoiseActor, isAutomaticAuthor, isOptedOut, isAgentBranch, SCHEDULE_DAYS } from './config.mjs'

const DATA = process.env.DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'data')
fs.mkdirSync(DATA, { recursive: true })
const FILE = path.join(DATA, 'state.json')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const OWNERS = [...ORGS.map((n) => ({ n, user: false })), ...USERS.map((n) => ({ n, user: true }))]
const ownerSet = new Set(OWNERS.map((o) => o.n.toLowerCase()))
const orgSet = new Set(ORGS.map((n) => n.toLowerCase()))
const ownerOf = (full) => full.split('/')[0]
const blocked = new Set(BLOCKED.map((b) => b.toLowerCase()))
const DAY = 864e5
const MONTH = 30 * DAY
const NEW_DAYS = 7 // a project or an organisation counts as new for this long
// 2: every repository carries the visibility GitHub reported. The token can see private repositories (code search
// with it returned two private LusoCryptoLabs repos on 2026-10-09), so nothing is shown unless private === false.
// 3: builders rediscovered with manifestOk (a copied package.json no longer makes a repository a builder)
const STATE_VERSION = 3
const AGENT_RULE = 2

export const bus = new EventEmitter()
// how the collector is doing, for /health: the last time an organisation feed answered (a 304 counts) and the last event
export const health = { startedAt: Date.now(), lastPollOk: 0, lastEventAt: 0 }
bus.setMaxListeners(1000)
export const state = { version: STATE_VERSION, profiles: {}, repos: {}, events: [], builders: [], orgRepos: [], orgReposAt: 0, discoveredAt: 0, groupsSeen: null, extra: {}, checked: {}, crawledAt: 0, filledAt: 0, announced: null, historyAt: 0, onchainAt: 0, fundedAt: 0, agentRule: 0, startedAt: Date.now() }
const ids = new Set()
// commits counted from a repository's commits list rather than from a push (readCommits), and what the pushes GitHub
// did send say: their heads, and each repository's latest. Kept as pushes arrive: read once per round of the commit
// lists, a push the daily fill brought in during the round went unseen and its head was counted again (2026-11-01, two)
const commitShas = new Set(), pushHeads = new Set(), lastPushAt = new Map()
// every commit that a push from GitHub's events already counted (the event keeps them in cs): a commit is counted once,
// whether it came in on a branch or in the merge of that branch. Measured 2026-11-18 against GitHub's own unique SHAs
// over 30 days: ckb-keyway 1061 against 443, fiber 183 against 72, wyltek-wallet 110 against 24
const countedShas = new Set()
const headOf = (e) => /\/commit\/([0-9a-f]{40})$/.exec(e.url || '')?.[1]
function notePush(e) {
  if (e.kind !== 'push' || e.shas) return
  if (e.at > (lastPushAt.get(e.repo) || '')) lastPushAt.set(e.repo, e.at)
  const h = headOf(e); if (h) pushHeads.add(h)
}
function readShas() {
  commitShas.clear(); pushHeads.clear(); lastPushAt.clear(); countedShas.clear()
  for (const e of state.events) for (const s of e.cs || []) countedShas.add(s)
  for (const e of state.events) notePush(e)
  // a counted commit that a push GitHub sent also brought in leaves the counted push
  state.events = state.events.filter((e) => {
    if (!e.shas) return true
    const kept = e.shas.filter((s) => !pushHeads.has(s))
    if (kept.length === e.shas.length) return true
    e.shas = kept
    if (!e.bot) e.commits = kept.length
    return kept.length > 0
  })
  for (const e of state.events) for (const s of e.shas || []) commitShas.add(s)
}

// ---------- accounts that declare themselves AI ----------
// the list in config.mjs, plus the ones whose own bio says so (read daily for the people at the top of the lists)
export const isAI = (login) => AI_ACCOUNTS.has(String(login).toLowerCase()) || !!state.profiles?.[String(login).toLowerCase()]?.ai
// their stored events become automatic and carry the mark, except releases (as for bots)
function markAI() {
  let n = 0
  for (const e of state.events) if (isAI(e.actor) && !e.ai) { e.ai = true; if (e.kind !== 'release') e.bot = true; n++ }
  if (n) { hlCache = null; console.log(`AI accounts: ${n} stored events marked`) }
}
export const isOperator = (login) => OPERATORS.has(String(login).toLowerCase())
// who is at the top of the lists, and has no bio on file from the last 14 days: read it once, and keep what it says
async function aiScan() {
  // the followed set is built once: built again for every stored event, it held the whole server for three minutes at each start (measured 2026-11-25)
  const now = Date.now(), followed = followedNow(now), L = leaders(state.events.filter((e) => followed(e.repo)), now), todo = new Set()
  for (const p of ['day', 'week', 'month']) for (const c of ['people', 'peopleCommits', 'reviewers', 'merged']) for (const [login] of L[p][c] || []) {
    const k = login.toLowerCase(), have = state.profiles[k]
    if (!isAI(login) && !isOperator(login) && (!have || now - have.at > 14 * DAY)) todo.add(login)
  }
  for (const login of [...todo].slice(0, 30)) {
    try {
      const r = await gh(`/users/${login}`)
      state.profiles[login.toLowerCase()] = { at: now, ai: AI_BIO.test(`${r.body?.bio || ''}`) }
      await sleep(400)
    } catch (err) { console.warn('bio', login, err.message) }
  }
  markAI(); save()
}

// ---------- persistence ----------
export function load() {
  if (!fs.existsSync(FILE)) return
  try {
    const s = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    Object.assign(state, s, { startedAt: Date.now() })
    if (s.version !== STATE_VERSION) {
      // older state has no visibility flags: keep the events (re-checked below) and rediscover everything else
      Object.assign(state, { version: STATE_VERSION, repos: {}, builders: [], orgRepos: [], orgReposAt: 0, discoveredAt: 0 })
      console.log('state from an older version: visibility will be checked again for every repository')
    }
    state.events.sort((a, b) => a.at.localeCompare(b.at))
    for (const e of state.events) ids.add(e.id)
    readShas()
    health.lastEventAt = Date.parse(state.events.at(-1)?.at || 0) || 0
    // discover again once when the rules change: 1, the ckb-context rule (topic-only false friends drop out);
    // 2, fourteen more searches (2026-10-10); 3, the fiber-network topic asks for chain words too (2026-10-29);
    // 4, apps that call a Fiber node (2026-11-02)
    if (state.ctxRule !== 5) { state.discoveredAt = 0; state.ctxRule = 5 } // 5: names and descriptions are searched too (2026-11-19)
    // work by AI agents on their own branches became automatic on 2026-10-10: stored pushes and branches carry their
    // branch; stored proposals are looked up once (markAgentProposals)
    // 2 (2026-10-19): ccr- branches, Claude Code's cloud sessions
    if (state.agentRule !== AGENT_RULE) for (const e of state.events) if (!e.bot && (e.kind === 'push' || e.kind === 'branch') && isAgentBranch(e.ref)) Object.assign(e, { bot: true, agent: true })
    // who asked to leave is taken out of what is stored
    state.events = state.events.filter((e) => !isOptedOut(e.actor))
    // accounts that declare themselves AI are their own category (2026-11-18): their stored events leave the human counts
    markAI()
    markSchedules()
    console.log(`loaded ${state.events.length} events, ${Object.keys(state.repos).length} repos, ${state.builders.length} builders`)
  } catch (err) { console.error('could not read state:', err.message) }
}
function save() {
  const tmp = FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify({ version: STATE_VERSION, repos: state.repos, events: state.events, builders: state.builders, orgRepos: state.orgRepos, orgReposAt: state.orgReposAt, discoveredAt: state.discoveredAt, groupsSeen: state.groupsSeen, extra: state.extra, checked: state.checked, crawledAt: state.crawledAt, filledAt: state.filledAt, announced: state.announced, ctxRule: state.ctxRule, moveRule: state.moveRule, historyAt: state.historyAt, onchainAt: state.onchainAt, agentRule: state.agentRule, profiles: state.profiles, aiRule: state.aiRule }))
  fs.renameSync(tmp, FILE)
}
setInterval(save, 60e3).unref()

// ---------- repositories ----------
const isPublic = (full) => state.repos[full]?.private === false
// the followed owners keep their own group; any other organisation gets one as soon as it is found; people go to builders
function groupFor(owner, type) {
  const o = OWNERS.find((x) => x.n.toLowerCase() === owner.toLowerCase())
  return o ? o.n : type === 'Organization' ? owner : 'builders'
}
function repoEntry(full, meta) {
  const owner = ownerOf(full)
  const r = state.repos[full] || (state.repos[full] = { name: full, owner })
  if (meta) {
    Object.assign(r, { desc: meta.description || '', topics: meta.topics || [], stars: meta.stargazers_count ?? r.stars ?? 0, lang: meta.language || '', pushedAt: meta.pushed_at, metaAt: Date.now() })
    if (meta.owner?.type) r.ownerType = meta.owner.type
    if (meta.created_at) r.createdAt = meta.created_at
    if ('fork' in meta) r.fork = !!meta.fork
    if (meta.default_branch) r.branch = meta.default_branch
    // asked by an old name, GitHub answers with the new one (renamed or moved): the old name is only an alias
    if (meta.full_name && meta.full_name.toLowerCase() !== full.toLowerCase()) r.movedTo = meta.full_name
    else delete r.movedTo
    // only an explicit "false" from GitHub makes a repository public here
    r.private = meta.private === false ? false : true
  }
  r.group = groupFor(owner, r.ownerType)
  return r
}
async function ensureMeta(full, force) {
  const r = repoEntry(full)
  // a private repository can turn public at any time: look again within the hour instead of the day
  const ttl = r.private === false ? 24 * 3600e3 : 3600e3
  if (!force && r.metaAt && r.ownerType && Date.now() - r.metaAt < ttl) return r
  const res = await gh(`/repos/${full}`)
  return repoEntry(full, res.body || { description: '', private: true })
}
// the events API stopped sending commit counts with a push (it keeps before and head): compare the two once
// the commits a push brought: the list of the compare between the two heads (up to 300), and how many more there were.
// A new branch has no before: its head alone
async function pushShas(repo, p) {
  if (!p.head) return { shas: [], extra: 1 }
  if (!p.before || /^0+$/.test(p.before)) return { shas: [p.head], extra: 0 }
  return once(`ps:${repo}@${p.before}..${p.head}`, async () => {
    const shas = []
    let total = 0
    for (let page = 1; page <= 3; page++) {
      const r = await gh(`/repos/${repo}/compare/${p.before}...${p.head}?per_page=100&page=${page}`)
      if (!r.body || !Array.isArray(r.body.commits)) break
      total = r.body.total_commits ?? total
      for (const c of r.body.commits) shas.push(c.sha)
      if (shas.length >= total || r.body.commits.length < 100) break
    }
    // the compare did not answer: the push is at least its head, and as many more as an old-style event said it had
    if (!shas.length) return { shas: [p.head], extra: Math.max(0, (typeof p.distinct_size === 'number' ? p.distinct_size : typeof p.size === 'number' ? p.size : 1) - 1) }
    return { shas, extra: Math.max(0, total - shas.length) }
  })
}
async function commitCount(repo, p) {
  if (typeof p.distinct_size === 'number') return p.distinct_size
  if (typeof p.size === 'number') return p.size
  if (!p.before || !p.head || /^0+$/.test(p.before)) return 1
  return once(`cc:${repo}@${p.before}..${p.head}`, async () => {
    const r = await gh(`/repos/${repo}/compare/${p.before}...${p.head}?per_page=1`)
    return Math.max(1, r.body?.total_commits ?? 1)
  })
}
function tagsFor(repo, text) {
  const hay = `${repo.name} ${repo.desc || ''} ${(repo.topics || []).join(' ')} ${text || ''}`
  return Object.entries(TAGS).filter(([, re]) => re.test(hay)).map(([k]) => k)
}

// ---------- one GitHub event -> one line ----------
const pr = (url) => once('pr:' + url, async () => { const r = await gh(url); return r.body ? { title: r.body.title, merged: r.body.merged, html: r.body.html_url, head: r.body.head?.ref || '', author: r.body.user?.login || '', authorAvatar: r.body.user?.avatar_url || '' } : null })
const prHtml = (apiUrl) => (apiUrl || '').replace('https://api.github.com/repos/', 'https://github.com/').replace('/pulls/', '/pull/')
async function normalise(e) {
  // an event GitHub marks private: its repository went private (or always was), so whatever it showed leaves the page
  if (e.public === false) { const r = state.repos[e.repo?.name]; if (r && r.private !== true) { r.private = true; hlCache = null; console.log(`private now: ${r.name}`) } return null }
  let actor = e.actor?.login || '', avatar = e.actor?.avatar_url || ''
  if (isOptedOut(actor)) return null // asked to leave: nothing of theirs comes in
  const repo = e.repo?.name
  const p = e.payload || {}
  // automation stays as quiet sparks on the grid; it costs no extra lookups and never enters the feed
  let bot = isNoiseActor(actor)
  let kind = null, title = '', url = `https://github.com/${repo}`, ref = '', commits = 0, agent = false, cs = null
  switch (e.type) {
    case 'PushEvent': {
      ref = (p.ref || '').replace('refs/heads/', '')
      if (ref === 'gh-pages') return null
      // already counted from the commits list (readCommits): the push came late
      if (p.head && commitShas.has(p.head)) return null
      kind = 'push'
      agent = !bot && isAgentBranch(ref)
      if (p.head) {
        url = `https://github.com/${repo}/commit/${p.head}`
        title = bot || agent ? ref : await once(`c:${repo}@${p.head}`, async () => { const r = await gh(`/repos/${repo}/commits/${p.head}`); return r.body ? r.body.commit.message.split('\n')[0] : '' })
      }
      if (!bot && !agent) {
        // only the commits no earlier push or commit list counted: a branch pushed, then merged, counts once
        const { shas, extra } = await pushShas(repo, p)
        const fresh = shas.filter((s) => !commitShas.has(s) && !countedShas.has(s))
        commits = fresh.length + extra
        if (!commits) return null // everything in this push was counted already
        for (const s of fresh) countedShas.add(s)
        cs = fresh
      }
      break
    }
    case 'PullRequestEvent': {
      const a = p.action
      // GitHub sends a merge as its own action ("merged", seen 2026-11-17 on nervosnetwork/fiber), not as "closed"
      if (!['opened', 'closed', 'merged', 'reopened'].includes(a) || !p.pull_request?.url) return null
      if (bot) { kind = a === 'closed' || a === 'merged' ? 'pr_closed' : 'pr_open'; title = p.pull_request.head?.ref || ''; url = prHtml(p.pull_request.url); break }
      const d = await pr(p.pull_request.url)
      if (!d) return null
      kind = a === 'merged' ? 'pr_merged' : a === 'closed' ? (d.merged ? 'pr_merged' : 'pr_closed') : 'pr_open'
      title = d.title; url = d.html
      // a merged pull request is credited to its author, the one who did the work (decided 2026-11-18). When the author
      // is a bot or an AI account the merge stays with whoever merged it
      if (kind === 'pr_merged' && d.author && d.author.toLowerCase() !== actor.toLowerCase() && !isNoiseActor(d.author) && !isAutomaticAuthor(d.author) && !isAI(d.author)) {
        actor = d.author; avatar = d.authorAvatar || ''; bot = false
      }
      agent = kind === 'pr_open' && isAgentBranch(d.head) // proposed by an agent; merging or closing it is a person's call
      break
    }
    case 'IssuesEvent': {
      if (!['opened', 'closed', 'reopened'].includes(p.action)) return null
      kind = p.action === 'closed' ? 'issue_closed' : 'issue_open'
      title = p.issue?.title || ''; url = p.issue?.html_url || url
      break
    }
    case 'IssueCommentEvent':
      kind = 'comment'; title = p.issue?.title || ''; url = p.comment?.html_url || p.issue?.html_url || url
      break
    case 'PullRequestReviewEvent':
    case 'PullRequestReviewCommentEvent': {
      kind = 'review'
      const d = !bot && p.pull_request?.url ? await pr(p.pull_request.url) : null
      title = d?.title || ''; url = p.review?.html_url || p.comment?.html_url || d?.html || prHtml(p.pull_request?.url) || url
      break
    }
    case 'ReleaseEvent':
      if (p.action && p.action !== 'published') return null
      kind = 'release'; title = p.release?.name || p.release?.tag_name || ''; url = p.release?.html_url || url
      break
    case 'CreateEvent':
      kind = p.ref_type === 'repository' ? 'repo' : p.ref_type === 'tag' ? 'tag' : 'branch'
      ref = p.ref || ''; title = p.ref_type === 'repository' ? (p.description || 'new repository') : ref
      agent = !bot && kind === 'branch' && isAgentBranch(ref)
      break
    case 'PublicEvent': kind = 'repo'; title = 'made public'; break
    case 'ForkEvent': kind = 'fork'; title = p.forkee?.full_name || ''; break
    case 'WatchEvent': kind = 'star'; break
    default: return null
  }
  const r = await ensureMeta(repo, e.type === 'PublicEvent')
  if (r.private !== false) return null
  const ai = isAI(actor)
  return { id: e.id, kind, repo, group: r.group, actor, avatar, title, url, ref, at: e.created_at, tags: tagsFor(r, title), bot: (bot || agent || ai) && kind !== 'release', ...(agent ? { agent: true } : {}), ...(ai ? { ai: true } : {}), ...(commits ? { commits } : {}), ...(cs?.length ? { cs } : {}) }
}

// ---------- intake ----------
async function intake(raw, source) {
  const list = []
  for (const e of raw.slice().reverse()) {
    if (ids.has(e.id)) continue
    ids.add(e.id)
    let n = null
    try { n = await normalise(e) } catch (err) { console.warn('skip event', e.id, err.message) }
    if (n) list.push(n)
  }
  admit(list, source)
}
function admit(list, source) {
  const fresh = []
  for (const n of list) {
    state.events.push(n)
    notePush(n)
    health.lastEventAt = Math.max(health.lastEventAt, Date.parse(n.at))
    // only events from the last few minutes pulse live; the backfill just fills the page
    if (Date.now() - new Date(n.at) < 15 * 60e3) fresh.push(n)
  }
  if (list.length) { state.events.sort((a, b) => a.at.localeCompare(b.at)); markSchedules() }
  if (fresh.length) {
    for (const n of fresh) bus.emit('event', n)
    console.log(`${new Date().toISOString().slice(11, 19)} ${source}: ${fresh.length} new`)
  }
  trim()
}
function trim() {
  const cut = new Date(Date.now() - POLL.keepDays * 864e5).toISOString()
  if (state.events.length && (state.events[0].at < cut || state.events.length > POLL.maxEvents)) {
    state.events.sort((a, b) => a.at.localeCompare(b.at))
    state.events = state.events.filter((e) => e.at >= cut).slice(-POLL.maxEvents)
    readShas()
  }
}

// ---------- loops ----------
async function pollOwners(backfill) {
  for (const o of OWNERS) {
    if (o.user) {
      // a person's feed only lists what that account did (and not what it did while a repository was private):
      // work in its repositories comes from each repository's own feed
      for (const full of (state.orgRepos || []).filter((f) => ownerOf(f).toLowerCase() === o.n.toLowerCase())) {
        try {
          const r = await gh(`/repos/${full}/events?per_page=${backfill ? 100 : 30}`, { conditional: !backfill })
          if (r.changed && Array.isArray(r.body)) await intake(r.body, full)
        } catch (err) { console.warn('repo', full, err.message) }
      }
    }
    for (let page = 1; page <= (backfill ? 3 : 1); page++) {
      try {
        const url = o.user ? `/users/${o.n}/events/public?per_page=100&page=${page}` : `/orgs/${o.n}/events?per_page=100&page=${page}`
        const r = await gh(url, { conditional: !backfill })
        if (r.status === 200 || r.status === 304) health.lastPollOk = Date.now()
        if (r.changed && Array.isArray(r.body)) {
          // a person's feed also lists what they did elsewhere: keep their own repositories and the followed ones
          const raw = o.user ? r.body.filter((e) => { const ow = ownerOf(e.repo?.name || '').toLowerCase(); return ownerSet.has(ow) || state.builders.includes(e.repo?.name) }) : r.body
          await intake(raw, o.n)
        }
        if (!r.body || r.body.length < 100) break
      } catch (err) { console.warn('owner', o.n, err.message); break }
    }
  }
}
async function ownerLoop() {
  await pollOwners(true)
  for (;;) { await sleep(POLL.orgsEverySec * 1000); await pollOwners(false) }
}
const extraRepos = () => Object.values(state.extra || {}).flatMap((o) => o.repos)
// every public repository known as CKB work, quiet or not: the long history counts those that have since gone quiet too
export const knownRepos = () => [...new Set([...(state.orgRepos || []), ...pollSet()])].filter((f) => isPublic(f))
const moved = (f) => !!state.repos[f]?.movedTo
const pollSet = () => [...new Set([...state.builders, ...extraRepos()])].filter((f) => !blocked.has(ownerOf(f).toLowerCase()) && !moved(f))
async function builderLoop() {
  for (;;) {
    const list = pollSet()
    if (!list.length) { await sleep(30e3); continue }
    const gap = (POLL.buildersCycleMin * 60e3) / list.length
    for (const full of list) {
      const t0 = Date.now()
      try {
        const r = await gh(`/repos/${full}/events?per_page=30`, { conditional: true })
        if (r.changed && Array.isArray(r.body)) await intake(r.body, full)
      } catch (err) { console.warn('repo', full, err.message) }
      await sleep(Math.max(0, gap - (Date.now() - t0)))
    }
  }
}

// ---------- commits, for when GitHub stops sending pushes ----------
// From about 11:00 UTC on 2026-10-30 nervosnetwork's and ckb-devrel's feeds carried no push for two days while pull
// requests and comments kept coming, and nervosnetwork/fiber took a commit. So the main branch of every repository with
// recent work by people is read as a list of commits too. A commit dated after the repository's last push (any branch)
// that is still not brought in commitsGraceMin later counts as a push of its own, one per author; a push that arrives
// after that with one of those commits as its head is dropped (normalise), so the work counts once. The new commits of a
// repository wait for each other: counting the older ones of a push before its newest was due let the push, arriving
// late with the newest as its head, count the older ones again.
export function commitWatch(now = Date.now()) {
  const from = new Date(now - POLL.commitsDays * DAY).toISOString()
  const list = new Set()
  for (const e of state.events) if (!e.bot && e.at >= from) list.add(e.repo)
  return [...list].filter((f) => isPublic(f) && !moved(f) && !blocked.has(ownerOf(f).toLowerCase()))
}
export async function readCommits(full, now = Date.now()) {
  const r = state.repos[full]
  // a 304 answers with the list read before, so commits still waiting for their push are looked at again
  const res = await gh(`/repos/${full}/commits?per_page=100`, { conditional: true })
  if (!r || !Array.isArray(res.body)) return []
  // more than 100 commits since the last look (janx/ckbadger: 1768 commits in 30 days on GitHub, 996 here): read on,
  // up to five pages, while the last commit of a page is still new to us
  const list = [...res.body], cut = Math.max(Date.parse(lastPushAt.get(full) || 0), now - 7 * DAY)
  for (let page = 2; page <= 5; page++) {
    const last = list.at(-1)
    if (list.length < (page - 1) * 100 || !last || !(Date.parse(last.commit?.committer?.date || last.commit?.author?.date || 0) > cut) || commitShas.has(last.sha) || countedShas.has(last.sha) || pushHeads.has(last.sha)) break
    const more = await gh(`/repos/${full}/commits?per_page=100&page=${page}`)
    if (!Array.isArray(more.body) || !more.body.length) break
    list.push(...more.body)
  }
  const after = Math.max(Date.parse(lastPushAt.get(full) || 0), now - 7 * DAY)
  const ripe = now - POLL.commitsGraceMin * 60e3
  const by = new Map()
  for (const c of list) {
    const date = c.commit?.committer?.date || c.commit?.author?.date
    const at = Date.parse(date || 0)
    // a push's own head is never counted again, whatever the clock of the machine that made it said
    if (!(at > after) || commitShas.has(c.sha) || countedShas.has(c.sha) || pushHeads.has(c.sha)) continue
    if (at > ripe) return []
    // merges made on github.com are committed by web-flow: the author is the person
    const actor = c.author?.login || (c.committer?.login !== 'web-flow' ? c.committer?.login : '')
    if (!actor || isOptedOut(actor)) continue
    if (!by.has(actor)) by.set(actor, { avatar: c.author?.avatar_url || c.committer?.avatar_url || '', list: [] })
    by.get(actor).list.push({ c, date })
  }
  const out = []
  for (const [actor, g] of by) {
    const top = g.list[0] // the list comes newest first
    const id = `c:${full}@${top.c.sha}`
    if (ids.has(id)) continue
    const bot = isAutomaticAuthor(actor)
    const title = (top.c.commit?.message || '').split('\n')[0]
    const n = { id, kind: 'push', repo: full, group: r.group, actor, avatar: g.avatar, title, url: top.c.html_url || `https://github.com/${full}/commit/${top.c.sha}`, ref: r.branch || '', at: top.date, tags: tagsFor(r, title), bot, ...(bot ? {} : { commits: g.list.length }), shas: g.list.map((x) => x.c.sha) }
    ids.add(id)
    for (const s of n.shas) commitShas.add(s)
    out.push(n)
  }
  if (out.length) admit(out, `${full} commits`)
  return out
}
async function commitLoop() {
  await sleep(120e3) // after the first feeds are in
  for (;;) {
    const repos = commitWatch()
    if (!repos.length) { await sleep(60e3); continue }
    const gap = (POLL.commitsCycleMin * 60e3) / repos.length
    let n = 0
    for (const full of repos) {
      const t0 = Date.now()
      try { n += (await readCommits(full)).length } catch (err) { console.warn('commits', full, err.message) }
      await sleep(Math.max(0, gap - (Date.now() - t0)))
    }
    if (n) console.log(`commits: ${n} pushes counted from ${repos.length} repositories' commit lists`)
  }
}

// every public, non-archived repository of the followed owners pushed in the last year: the quiet cells of the grid
export async function listOwnerRepos() {
  const year = Date.now() - 365 * 864e5
  const out = []
  for (const o of OWNERS) {
    for (let page = 1; page <= 5; page++) {
      const url = o.user ? `/users/${o.n}/repos?type=owner&sort=pushed&per_page=100&page=${page}` : `/orgs/${o.n}/repos?type=public&sort=pushed&per_page=100&page=${page}`
      const r = await gh(url)
      const items = r.body || []
      let old = false
      for (const m of items) {
        if (new Date(m.pushed_at) < year) { old = true; continue }
        // a followed repository that turned private leaves the page at once (the token may see private ones)
        if (m.private !== false && state.repos[m.full_name] && state.repos[m.full_name].private !== true) { state.repos[m.full_name].private = true; hlCache = null; console.log(`private now: ${m.full_name}`) }
        if (m.archived || m.fork || m.private !== false) continue
        repoEntry(m.full_name, m)
        out.push(m.full_name)
      }
      if (old || items.length < 100) break
    }
  }
  state.orgRepos = out
  state.orgReposAt = Date.now()
  save()
  console.log(`owners: ${out.length} public repositories pushed in the last year`)
}

// a dependency only counts in the project's own manifest: at the root or a few levels into a monorepo, never in a
// copy of someone else's (the AppImage catalogue keeps Neuron's package.json under database/Neuron/, measured 2026-10-09)
const SKIP_DIRS = /(^|\/)(node_modules|vendor|third_party|database|data|fixtures?|test-fixtures|testdata|\.github)\//i
function manifestOk(p) { return !!p && p.split('/').length <= 3 && !SKIP_DIRS.test(p) }
// a source file that calls Fiber lives at any depth (app/src-tauri/src/fnn/rpc.rs), but still not in someone else's copy
function sourceOk(p) { return !!p && !SKIP_DIRS.test(p) }
const SEARCHES = [...CODE_SEARCHES.map((q) => [q, manifestOk]), ...SOURCE_SEARCHES.map((q) => [q, sourceOk])]

const LOOSE_TOPICS = ['topic:ckb', 'topic:fiber-network']
// builders: public repositories that depend on CKB libraries, call a Fiber node or carry CKB topics, outside the
// followed owners
export async function discover() {
  const found = new Map()
  for (const [q, pathOk] of SEARCHES) {
    for (let page = 1; page <= 10; page++) {
      const r = await gh(`/search/code?q=${encodeURIComponent(q)}&per_page=100&page=${page}`, { search: true })
      await sleep(POLL.codeSearchMs)
      const items = r.body?.items || []
      for (const it of items) if (it.repository && pathOk(it.path)) found.set(it.repository.full_name, { meta: null, code: true })
      if (items.length < 100) break
    }
  }
  for (const q of TOPIC_SEARCHES) {
    for (let page = 1; page <= 5; page++) {
      const r = await gh(`/search/repositories?q=${encodeURIComponent(q)}&per_page=100&page=${page}&sort=updated`, { search: true })
      await sleep(POLL.repoSearchMs)
      const items = r.body?.items || []
      for (const it of items) { const f = found.get(it.full_name); found.set(it.full_name, { meta: it, code: !!f?.code, topics: [...(f?.topics || []), q] }) }
      if (items.length < 100) break
    }
  }
  // by name and description: kept only when the text itself, or the README, says it is chain work
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)
  let readmes = 0
  for (const q of TEXT_SEARCHES) {
    for (let page = 1; page <= 3; page++) {
      const r = await gh(`/search/repositories?q=${encodeURIComponent(q.replace('{since}', since))}&per_page=100&page=${page}&sort=updated`, { search: true })
      await sleep(POLL.repoSearchMs)
      const items = r.body?.items || []
      for (const it of items) {
        if (found.has(it.full_name) || it.fork || it.archived || it.private !== false) continue
        let ok = textIsCkb(it)
        if (ok === null && readmes < 80 && state.textNo?.[it.full_name] !== it.pushed_at) { // the name says ckb and nothing explains it: the README decides, once per push
          readmes++
          const rd = await gh(`/repos/${it.full_name}/readme`)
          let text = ''
          try { text = Buffer.from(rd.body?.content || '', 'base64').toString('utf8').slice(0, 6000) } catch {}
          ok = README_CKB.test(text) && !CKB_NOT.test(text)
          if (!ok) (state.textNo ||= {})[it.full_name] = it.pushed_at
        }
        if (ok) found.set(it.full_name, { meta: it, code: true, text: true })
      }
      if (items.length < 100) break
    }
  }
  const keep = []
  const recent = Date.now() - 180 * 864e5
  for (const [full, hit] of found) {
    if (ownerSet.has(ownerOf(full).toLowerCase()) || blocked.has(ownerOf(full).toLowerCase())) continue
    let m = hit.meta
    if (!m) { const r = await gh(`/repos/${full}`); m = r.body }
    if (!m || m.private !== false || m.fork || m.archived) continue
    // found only through a topic other fields use too (ckb, fiber-network): it must also look like chain work
    if (!hit.code && (hit.topics || []).every((q) => LOOSE_TOPICS.includes(q)) && !ckbContext(m)) continue
    repoEntry(full, m)
    if (new Date(m.pushed_at) > recent) keep.push(full)
  }
  state.builders = keep
  state.discoveredAt = Date.now()
  save()
  console.log(`discovery: ${found.size} candidates, ${keep.length} active public builders`)
}
// events kept from before visibility was recorded: check each repository once
// every repository with stored events, unless looked at in the last 6 hours: a repository that went private sends no
// public event again, so without this its stored work would stay on the page for 30 days (seen 2026-10-19)
async function verifyEventRepos(maxAgeMs = 6 * 3600e3) {
  const todo = [...new Set(state.events.map((e) => e.repo))].filter((full) => { const r = state.repos[full]; return r?.private === undefined || (r.private === false && Date.now() - (r.metaAt || 0) >= maxAgeMs) })
  let hidden = 0
  for (const full of todo) { try { const r = await ensureMeta(full, true); if (r.private !== false) hidden++ } catch (err) { console.warn('verify', full, err.message) } }
  if (hidden) hlCache = null
  if (todo.length) console.log(`visibility checked for ${todo.length} repositories in the stored events${hidden ? `, ${hidden} not public` : ''}`)
}
// repositories stored before the owner type was recorded: fetch their metadata again, once
async function fillOwnerTypes() {
  const todo = [...new Set([...state.builders, ...state.events.map((e) => e.repo)])].filter((full) => state.repos[full] && !state.repos[full].ownerType)
  for (const full of todo) { try { await ensureMeta(full, true) } catch (err) { console.warn('owner type', full, err.message) } }
  if (todo.length) { save(); console.log(`owner type recorded for ${todo.length} repositories`) }
  typesReady = true
}
// pushes stored before commits were counted: find them again in the repository's event list (GitHub keeps 300 events
// or 90 days) and compare; a push GitHub no longer lists counts as one commit, the least it can be
async function backfillCommits() {
  const need = new Map()
  for (const e of state.events) if (e.kind === 'push' && !e.bot && e.commits == null) { if (!need.has(e.repo)) need.set(e.repo, new Map()); need.get(e.repo).set(e.id, e) }
  let found = 0, guessed = 0
  for (const [repo, list] of need) {
    try {
      for (let page = 1; page <= 3 && list.size; page++) {
        const r = await gh(`/repos/${repo}/events?per_page=100&page=${page}`)
        for (const raw of r.body || []) {
          const e = list.get(raw.id)
          if (!e || raw.type !== 'PushEvent') continue
          e.commits = await commitCount(repo, raw.payload || {}); list.delete(raw.id); found++
        }
        if (!r.body || r.body.length < 100) break
      }
    } catch (err) { console.warn('commits', repo, err.message) }
    for (const e of list.values()) { e.commits = 1; guessed++ }
  }
  if (found + guessed) { save(); console.log(`commits counted for ${found} stored pushes, ${guessed} set to one`) }
}
// pushes on a schedule (SCHEDULE_DAYS): the same title from one account to one project on many different days. Once
// a group qualifies, all its stored pushes count as automatic, and they stay so.
const pushKey = (e) => `${e.actor}|${e.repo}|${(e.title || '').trim()}`
export function scheduled(events) {
  const days = new Map()
  for (const e of events) {
    if (e.kind !== 'push' || (e.bot && !e.sched) || !(e.title || '').trim()) continue
    const k = pushKey(e)
    let d = days.get(k)
    if (!d) days.set(k, (d = new Set()))
    d.add(e.at.slice(0, 10))
  }
  return new Set([...days].filter(([, d]) => d.size >= SCHEDULE_DAYS).map(([k]) => k))
}
function markSchedules() {
  const keys = scheduled(state.events)
  if (!keys.size) return
  let n = 0
  for (const e of state.events) if (e.kind === 'push' && !e.bot && keys.has(pushKey(e))) { Object.assign(e, { bot: true, sched: true }); n++ }
  if (n) console.log(`schedules: ${n} pushes counted as automatic`)
}
// proposals stored before the agent rule: their head branch, read once
async function markAgentProposals() {
  if (state.agentRule === AGENT_RULE) return
  let n = 0
  for (const e of state.events) {
    if (e.bot || e.kind !== 'pr_open') continue
    const m = String(e.url).match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/)
    if (!m) continue
    try { const d = await pr(`https://api.github.com/repos/${m[1]}/pulls/${m[2]}`); if (isAgentBranch(d?.head)) { Object.assign(e, { bot: true, agent: true }); n++ } } catch (err) { console.warn('agent', e.url, err.message) }
  }
  state.agentRule = AGENT_RULE
  save()
  console.log(`agent rule: ${n} stored proposals came from AI agents`)
}
// ---------- owners nobody listed: the people at work, and suggestions from the page ----------
// a repository is chain work when it says so beyond the bare word ckb
function ckbContext(m) {
  const text = `${m.name} ${m.description || ''} ${(m.topics || []).join(' ')}`
  return CKB_CONTEXT.test(text) && !CKB_NOT.test(text)
}
// A repository found by its name or description. true: the text says chain work (Nervos by name, or ckb with a word of
// context). false: not CKB (Kurdish, a keyboard driver, "nervosa"). null: "ckb" in the name and nothing else to go by.
const NERVOS = /\bnervos\b/i, CKB_WORD = /(^|[^a-z0-9])ckb([^a-z0-9]|$)/i, TEXT_NOT = /ckb-next|corsair|keyboard|rgb driver|nervos[ao]\b/i
function textIsCkb(m) {
  const text = `${m.name} ${m.description || ''} ${(m.topics || []).join(' ')}`
  if (CKB_NOT.test(text) || TEXT_NOT.test(`${m.full_name || ''} ${text}`)) return false
  if (NERVOS.test(text)) return m.description || (m.topics || []).length ? true : null // a repository called just "nervos", with nothing said: the README decides
  if (!CKB_WORD.test(text)) return false
  const rest = text.replace(/ckb/ig, ' ')
  return CKB_CONTEXT.test(rest) ? true : null
}
function vetRepo(m) {
  const topics = (m.topics || []).filter((x) => VET_TOPICS.includes(x))
  const named = VET_TEXT.test(`${m.name} ${m.description || ''}`)
  if (!topics.length && !named) return false
  // only the word ckb (as a topic or in the name): ask for more
  const onlyCkb = topics.every((x) => x === 'ckb') && !/nervos|rgb\+\+|rgbpp|spore/i.test(`${m.name} ${m.description || ''}`)
  return onlyCkb ? ckbContext(m) : true
}
// the first search that finds one of the repositories asked about (live): a hit in an older one does not end it
// (chukwuma619 on 2026-11-02: CCC in repositories untouched for months, the Fiber app 22 searches further down)
async function codeHits(login, type, live) {
  const scope = type === 'Organization' ? 'org' : 'user'
  for (const [q, pathOk] of SEARCHES) {
    const r = await gh(`/search/code?q=${encodeURIComponent(`${q} ${scope}:${login}`)}&per_page=20`, { search: true })
    await sleep(POLL.codeSearchMs)
    const items = (r.body?.items || []).filter((it) => it.repository && pathOk(it.path) && live.has(it.repository.full_name))
    if (items.length) return items.map((it) => it.repository.full_name)
  }
  return []
}
// does this owner have public CKB work from the last 30 days? deep adds the code search, used for suggestions
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/ // what GitHub allows in a login
export async function vetOwner(login, { deep = false } = {}) {
  if (!LOGIN_RE.test(login)) return { ok: false, reason: 'invalid' }
  if (blocked.has(login.toLowerCase())) return { ok: false, reason: 'none', login }
  const u = await gh(`/users/${login}`)
  if (!u.body) return { ok: false, reason: 'missing', login }
  const name = u.body.login, type = u.body.type
  if (ownerSet.has(name.toLowerCase())) return { ok: true, already: true, login: name, type, repos: [] }
  const res = await gh(`/users/${name}/repos?type=owner&sort=pushed&per_page=100`)
  const since = Date.now() - VET.activeDays * DAY
  const live = (res.body || []).filter((m) => m.private === false && !m.fork && !m.archived && Date.parse(m.pushed_at) > since)
  let hits = live.filter(vetRepo).map((m) => m.full_name)
  if (deep && !hits.length && live.length) {
    const found = new Set(await codeHits(name, type, new Set(live.map((m) => m.full_name))))
    hits = live.filter((m) => found.has(m.full_name)).map((m) => m.full_name)
  }
  hits = hits.slice(0, VET.maxRepos)
  for (const m of live) if (hits.includes(m.full_name)) repoEntry(m.full_name, m)
  if (!hits.length) return { ok: false, reason: 'none', login: name, type }
  const known = new Set(pollSet())
  return { ok: true, already: hits.every((f) => known.has(f)), login: name, type, repos: hits }
}
async function addOwner(v, source) {
  const key = v.login.toLowerCase(), prev = state.extra[key]
  const fresh = v.repos.filter((f) => !pollSet().includes(f))
  state.extra[key] = { login: v.login, type: v.type, source: prev?.source || source, addedAt: prev?.addedAt || Date.now(), repos: [...new Set([...(prev?.repos || []), ...v.repos])] }
  // their recent events now, so the page shows them on its next refresh instead of after a whole polling cycle
  for (const full of fresh) {
    try { const r = await gh(`/repos/${full}/events?per_page=100`); if (Array.isArray(r.body)) await intake(r.body, full) } catch (err) { console.warn('repo', full, err.message) }
  }
  save()
  console.log(`${source}: ${v.login} added with ${fresh.length} repositories`)
  return fresh
}
// people at work in the followed repositories often keep CKB projects of their own: look at each at most once a week
async function crawlPeople() {
  const followed = followedNow(Date.now())
  const from = new Date(Date.now() - MONTH).toISOString()
  const people = [...new Set(state.events.filter((e) => !e.bot && e.at >= from && followed(e.repo)).map((e) => e.actor))]
  let looked = 0, added = 0
  for (const login of people) {
    const key = login.toLowerCase()
    if (ownerSet.has(key) || blocked.has(key) || Date.now() - (state.checked[key] || 0) < VET.recheckDays * DAY) continue
    if (looked++ >= VET.crawlPerCycle) break
    state.checked[key] = Date.now()
    try { const v = await vetOwner(login); if (v.ok && !v.already && (await addOwner(v, 'found')).length) added++ } catch (err) { console.warn('crawl', login, err.message) }
  }
  save()
  if (looked) console.log(`crawl: looked at ${looked} people, ${added} added`)
}
// suggestions from the page: a few per visitor and per hour, checked one at a time
const jobs = new Map()
const asked = new Map() // ip -> times
let askedAll = []
let line = Promise.resolve()
export function propose(raw, ip) {
  const login = String(raw || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').split(/[/?#\s]/)[0]
  if (!LOGIN_RE.test(login)) return { status: 'invalid', login }
  const now = Date.now()
  const mine = (asked.get(ip) || []).filter((x) => now - x < 3600e3)
  askedAll = askedAll.filter((x) => now - x < 3600e3)
  if (mine.length >= VET.perIpPerHour || askedAll.length >= VET.allPerHour) return { status: 'limited' }
  mine.push(now); asked.set(ip, mine); askedAll.push(now)
  const job = { id: Math.random().toString(36).slice(2, 12), status: 'checking', login }
  jobs.set(job.id, job)
  setTimeout(() => jobs.delete(job.id), 3600e3).unref()
  line = line.then(async () => {
    try {
      const v = await vetOwner(login, { deep: true })
      if (!v.ok) Object.assign(job, { status: v.reason, login: v.login || login })
      else if (v.already) Object.assign(job, { status: 'already', login: v.login })
      else { const fresh = await addOwner(v, 'suggested'); Object.assign(job, { status: fresh.length ? 'added' : 'already', login: v.login, repos: fresh }) }
    } catch (err) { job.status = 'error'; console.warn('suggestion', login, err.message) }
  })
  return job
}
export const proposal = (id) => jobs.get(id) || null

// an organisation's feed keeps only its last 300 events, bots included, so on a busy week it reaches back a few days
// (measured 2026-10-09: nervosnetwork/fiber had 7 human events on 2 October on GitHub and 1 here). Once a day every
// followed repository's own list fills the gaps for the last 8 days.
async function fillWeek() {
  const since = Date.now() - 8 * DAY
  const list = [...new Set([...(state.orgRepos || []), ...pollSet()])]
  const before = state.events.length
  for (const full of list) {
    for (let page = 1; page <= 3; page++) {
      try {
        const r = await gh(`/repos/${full}/events?per_page=100&page=${page}`)
        if (!Array.isArray(r.body) || !r.body.length) break
        await intake(r.body, full)
        if (r.body.length < 100 || Date.parse(r.body[r.body.length - 1].created_at) < since) break
      } catch (err) { console.warn('fill', full, err.message); break }
    }
  }
  state.filledAt = Date.now()
  save()
  console.log(`week filled from ${list.length} repositories: ${state.events.length - before} events added`)
}

async function discoverLoop() {
  // groups that came in through the explorer before the rule above: not newcomers either
  for (const o of Object.values(state.extra || {})) if (o.source === 'onchain' && state.groupsSeen) for (const f of o.repos) { const g = state.repos[f]?.group; if (g && state.groupsSeen[g] > 1) state.groupsSeen[g] = 0 }
  try { await listOwnerRepos() } catch (err) { console.warn('owner repos', err.message) }
  await verifyEventRepos(0) // on every start, all of them: a deploy is how a fix like this one arrives
  await fillOwnerTypes()
  await backfillCommits()
  await markAgentProposals()
  // 2: the new names are followed too (2026-11-01)
  if (state.moveRule !== 2) { try { await findMoves([...knownRepos(), ...historyNames()]); state.moveRule = 2; save() } catch (err) { console.warn('moves', err.message) } }
  if (Date.now() - (state.filledAt || 0) > DAY) { try { await fillWeek() } catch (err) { console.warn('fill', err.message) } }
  for (;;) {
    if (Date.now() - (state.historyAt || 0) > DAY) { try { await refreshHistory(knownRepos()); state.historyAt = Date.now(); save() } catch (err) { console.warn('history', err.message) } }
    if (Date.now() - (state.onchainAt || 0) > DAY) { try { await refreshOnchain(knownRepos()); await followOnchain(); await findMoves([]); state.onchainAt = Date.now(); save() } catch (err) { console.warn('onchain', err.message) } }
    if (Date.now() - (state.aiAt || 0) > DAY) { try { await aiScan(); state.aiAt = Date.now() } catch (err) { console.warn('ai scan', err.message) } }
    // fundedAt is not saved: a deploy that adds a project to FUNDED follows it at once
    if (Date.now() - (state.fundedAt || 0) > DAY) {
      try { await followFunded(); await refreshHistory(FUNDED.flatMap((f) => fundedRepos(f.follow))); state.fundedAt = Date.now(); save() } catch (err) { console.warn('funded', err.message) }
    }
    if (Date.now() - (state.orgReposAt || 0) > POLL.discoverEveryHours * 3600e3) { try { await listOwnerRepos() } catch (err) { console.warn('owner repos', err.message) } await verifyEventRepos() }
    if (Date.now() - state.discoveredAt > POLL.discoverEveryHours * 3600e3) { try { await discover() } catch (err) { console.warn('discovery', err.message) } }
    if (Date.now() - (state.crawledAt || 0) > POLL.discoverEveryHours * 3600e3) { try { await crawlPeople(); state.crawledAt = Date.now() } catch (err) { console.warn('crawl', err.message) } }
    if (Date.now() - (state.filledAt || 0) > DAY) { try { await fillWeek() } catch (err) { console.warn('fill', err.message) } }
    await sleep(15 * 60e3)
  }
}

// ---------- new projects ----------
// a followed public repository created in the last 14 days is news; each one is announced once, to the open pages and
// to the browsers that asked for new projects. The ones present when this started are listed but not announced.
const NEWS_DAYS = 14
// a fork is not a new project, and only a followed organisation is CKB by default: a followed person also keeps other
// work (LusoCryptoLabs' fork of fiber and its test suite for a personal site were both listed, 2026-10-29). The
// owner's name stays out of the text: "LusoCryptoLabs" says crypto, which passed every one of its repositories. A
// .github repository holds an account's community files, never a project (LusoCryptoLabs/.github was announced on
// 2026-11-02). Dropping the owner's name from descriptions too, or owner/owner repositories, also dropped two real
// projects that day (gpBlockchain/ckb-contract-flow-html, whose description is its own link, and UTXOPlay/UTXOPlay)
function newsWorthy(full, r) {
  const [owner, name] = full.split('/')
  if (r.fork || name.toLowerCase() === '.github') return false
  return orgSet.has(owner.toLowerCase()) || ckbContext({ name, description: r.desc, topics: r.topics })
}
export function news(now = Date.now()) {
  const followed = followedNow(now)
  const out = []
  for (const full of new Set([...(state.orgRepos || []), ...pollSet(), ...state.events.map((e) => e.repo)])) {
    const r = state.repos[full]
    if (!r?.createdAt || now - Date.parse(r.createdAt) > NEWS_DAYS * DAY || !followed(full)) continue
    if (!newsWorthy(full, r)) continue
    const at = state.announced?.[full]
    out.push({ name: full, group: r.group, desc: r.desc || '', lang: r.lang || '', createdAt: r.createdAt, announcedAt: at > 1 ? at : null })
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
// repositories stored before the fork flag was kept (2026-10-29): look again at the recent ones, the ones news reads
async function forkFlags() {
  for (const [full, r] of Object.entries(state.repos)) {
    if (r.fork !== undefined || !r.createdAt || Date.now() - Date.parse(r.createdAt) > NEWS_DAYS * DAY) continue
    try { await ensureMeta(full, true) } catch (err) { console.warn('fork flag', full, err.message) }
  }
  save()
}
function announceNews() {
  if (!typesReady) return
  const list = news(), seeding = !state.announced
  if (seeding) state.announced = {}
  for (const n of list) {
    if (state.announced[n.name]) continue
    // the ones already there when this started are marked 1: known, never announced
    state.announced[n.name] = seeding ? 1 : Date.now()
    if (!seeding) { bus.emit('news', { ...n, announcedAt: state.announced[n.name] }); console.log(`news: ${n.name}`) }
  }
  for (const [k, at] of Object.entries(state.announced)) if (at > 1 && Date.now() - at > 60 * DAY) delete state.announced[k]
}
setInterval(() => { try { announceNews() } catch (err) { console.warn('news', err.message) } }, 60e3).unref()

// the pure rules, for the tests
export { ckbContext, vetRepo, textIsCkb, leaders, manifestOk, normalise, intake, newsWorthy, markAI, aiScan, readShas }
export const invalidate = () => { hlCache = null }

// repositories behind scripts the explorer knows: followed like an owner someone suggested, so their work shows
async function followOnchain() {
  const known = new Set(knownRepos().map((f) => f.toLowerCase()))
  for (let full of onchainRepos()) {
    if (known.has(full.toLowerCase()) || blocked.has(ownerOf(full).toLowerCase())) continue
    let r = await ensureMeta(full)
    // the explorer may still name a repository by its old name: follow the new one
    if (r.movedTo) { full = r.movedTo; if (known.has(full.toLowerCase())) continue; r = await ensureMeta(full) }
    const owner = ownerOf(full), key = owner.toLowerCase()
    if (r.private !== false || blocked.has(key)) continue
    const prev = state.extra[key]
    if (prev?.repos.includes(full)) continue
    // a script already on chain is not a newcomer: its group is never marked new
    if (state.groupsSeen && !(r.group in state.groupsSeen)) state.groupsSeen[r.group] = 0
    await addOwner({ login: owner, type: r.ownerType || 'User', repos: [full] }, 'onchain')
  }
}

// Renamed or moved repositories: their old names answer with the new one, and GitHub's statistics for both are the
// same rows. Found 2026-11-01: cryptape/omnilock (now nervosnetwork/omnilock) and ickb/v1-core (now ickb/contracts) were
// counted twice in the monthly history. The repository is followed and counted under its new name from then on, its
// rows read again from GitHub when the history has none under that name yet (the explorer still named ckb-cell/unique-cell
// and ckb-ecofund/ckb-proxy-locks by their old names, and nothing followed the new ones).
export async function findMoves(names) {
  for (const full of new Set(names)) { try { await ensureMeta(full, true) } catch (err) { console.warn('moves', full, err.message) } }
  const moves = Object.values(state.repos).filter((r) => r.movedTo)
  const to = new Map(moves.map((r) => [r.name, r.movedTo]))
  const swap = (list) => [...new Set(list.map((f) => to.get(f) || f))]
  state.builders = swap(state.builders)
  for (const o of Object.values(state.extra || {})) o.repos = swap(o.repos)
  for (const r of moves) { try { await ensureMeta(r.movedTo) } catch (err) { console.warn('moves', r.movedTo, err.message) } }
  const n = forgetRepos([...to.keys()]), have = new Set(historyNames())
  const missing = [...new Set(to.values())].filter((f) => !have.has(f) && isPublic(f) && !moved(f))
  if (missing.length) await refreshHistory(missing)
  if (names.length || n || missing.length) console.log(`moves: ${moves.length} old names known${n ? `, ${n} dropped from the history` : ''}${missing.length ? `, ${missing.length} read under the new name` : ''}`)
  save()
  return moves.map((r) => r.name)
}

// the public repositories behind a FUNDED entry: the ones it names, or every known one of an owner named alone
export function fundedRepos(follow) {
  const known = knownRepos(), key = (s) => s.toLowerCase()
  return [...new Set(follow.flatMap((n) => known.filter((f) => (n.includes('/') ? key(f) === key(n) : key(ownerOf(f)) === key(n)))))]
}
export const peopleEvents = () => state.events.filter((e) => !e.bot)

// projects the Community Fund DAO pays for (FUNDED in config.mjs), followed like an owner someone suggested. An owner
// alone brings its public repositories pushed in the last year, so a new one joins at the next daily look.
export async function followFunded(list = FUNDED) {
  for (const name of list.flatMap((f) => f.follow)) {
    const owner = ownerOf(name), key = owner.toLowerCase()
    if (blocked.has(key) || ownerSet.has(key)) continue
    let repos = [name]
    if (!name.includes('/')) {
      const res = await gh(`/users/${owner}/repos?type=owner&sort=pushed&per_page=100`)
      const year = Date.now() - 365 * DAY
      repos = (res.body || []).filter((m) => m.private === false && !m.fork && !m.archived && Date.parse(m.pushed_at) > year).map((m) => repoEntry(m.full_name, m).name)
    } else if ((await ensureMeta(name)).private !== false) continue
    const fresh = repos.filter((f) => !state.extra[key]?.repos.includes(f))
    if (!fresh.length) continue
    // paid for by the community, so not newcomers: their groups are never marked new
    for (const f of fresh) { const g = state.repos[f].group; if (state.groupsSeen && !(g in state.groupsSeen)) state.groupsSeen[g] = 0 }
    await addOwner({ login: owner, type: state.repos[fresh[0]].ownerType || 'User', repos: fresh }, 'funded')
  }
}

export function start() {
  load()
  loadHistory(DATA)
  loadAwards(DATA)
  const award = () => { try { const n = scanAwards(state.events, [...peopleMonths().values()].filter((p) => !isAI(p.login))); if (n) console.log(`awards: ${n} new`) } catch (err) { console.warn('awards', err.message) } }
  setTimeout(award, 20e3).unref(); setInterval(award, 30 * 60e3).unref()
  loadOnchain(DATA)
  forkFlags().catch((e) => console.warn('fork flags', e.message))
  ownerLoop().catch((e) => console.error('owner loop died', e))
  builderLoop().catch((e) => console.error('builder loop died', e))
  discoverLoop().catch((e) => console.error('discovery loop died', e))
  commitLoop().catch((e) => console.error('commit loop died', e))
}

// ---------- what the page needs ----------
// public repositories of the followed owners and the current builders, and only while their owner has people at work:
// an organisation or a builder with no human event in 30 days leaves the page and comes back with the next one
// It reads every stored event, and a page such as the sitemap asks it once per project (400 times, 10 s on the lab on
// 2026-12-01, with the server blocked), so the answer is kept for a minute while the events and the lists stay the same.
let followedMemo = { key: '', fn: null }
function followedNow(now) {
  const last = state.events[state.events.length - 1]
  const key = `${Math.floor(now / 60e3)}|${state.events.length}|${last?.id || ''}|${state.builders.length}|${Object.keys(state.repos).length}`
  if (followedMemo.key === key) return followedMemo.fn
  const fn = followedFresh(now)
  followedMemo = { key, fn }
  return fn
}
function followedFresh(now) {
  const builders = new Set(pollSet())
  const from = new Date(now - MONTH).toISOString()
  const active = new Set()
  for (const e of state.events) if (!e.bot && e.at >= from && isPublic(e.repo)) active.add(ownerOf(e.repo).toLowerCase())
  return (full) => { const o = ownerOf(full).toLowerCase(); return isPublic(full) && !blocked.has(o) && (ownerSet.has(o) || builders.has(full)) && active.has(o) }
}
// the first time a group shows up; the ones present when this started count as old. Nothing is marked until every
// stored repository has its owner type, or the organisations sorted out of builders would all look new
let typesReady = false
function markGroups(groups, now) {
  if (!typesReady) return
  const seeding = !state.groupsSeen
  if (seeding) state.groupsSeen = {}
  for (const g of groups) if (!(g in state.groupsSeen)) state.groupsSeen[g] = seeding ? 0 : now
}
// the most active projects, people and organisations over the last day, week and month (people only, automation left out)
function leaders(ev, now) {
  const out = {}
  for (const [key, ms] of [['day', DAY], ['week', 7 * DAY], ['month', MONTH]]) {
    const from = new Date(now - ms).toISOString()
    const m = { repos: new Map(), commits: new Map(), pushes: new Map(), people: new Map(), peopleCommits: new Map(), orgs: new Map(), reviewers: new Map(), merged: new Map(), ai: new Map(), operators: new Map() }
    let aiUpdates = 0
    const add = (map, k, n = 1) => map.set(k, (map.get(k) || 0) + n)
    const avatar = new Map(), burst = new Map()
    for (const e of ev) {
      // an AI account has its own list and does not enter the human ones
      if (e.ai && e.at >= from && e.kind !== 'branch') { aiUpdates++; add(m.ai, e.actor); if (e.avatar) avatar.set(e.actor, e.avatar); continue }
      if (e.bot || e.at < from || e.kind === 'branch') continue
      // the people who make Pulse are not ranked: their work is in the totals and in a list of its own, with their mark
      if (isOperator(e.actor)) { add(m.operators, e.actor); if (e.avatar) avatar.set(e.actor, e.avatar); continue }
      // a burst must not win a medal: on 2026-10-03 an agent working as one person opened 62 branches and 43 pull
      // requests in two hours. Per person, per project and per hour at most 10 updates count; opening a branch never does
      const b = `${e.actor}|${e.repo}|${e.at.slice(0, 13)}`, nb = (burst.get(b) || 0) + 1
      burst.set(b, nb)
      if (nb > 10) continue
      add(m.repos, e.repo); add(m.people, e.actor)
      if (e.kind === 'review') add(m.reviewers, e.actor)
      if (e.kind === 'pr_merged') add(m.merged, e.actor)
      if (e.avatar) avatar.set(e.actor, e.avatar)
      if (e.kind === 'push') { add(m.pushes, e.repo); add(m.commits, e.repo, e.commits || 1); add(m.peopleCommits, e.actor, e.commits || 1) }
      const g = state.repos[e.repo]?.group
      if (g && g !== 'builders') add(m.orgs, g)
    }
    const top = (map) => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5)
    // the period's counts and its activity in columns (hours for a day, days for a week or a month), for the share cards
    const slots = key === 'day' ? 24 : Math.round(ms / DAY), slot = ms / slots, bars = new Array(slots).fill(0)
    // the counts on the cards are the page's own: every update by people
    let updates = 0
    const who = new Set(), where = new Set(), kinds = { code: 0, change: 0, talk: 0, version: 0, interest: 0 }
    for (const e of ev) { if (e.bot || e.at < from) continue; updates++; kinds[KIND_FAMILY[e.kind] || 'code']++; who.add(e.actor); where.add(e.repo); const i = Math.floor((Date.parse(e.at) - (now - ms)) / slot); if (i >= 0 && i < slots) bars[i]++ }
    out[key] = {
      stats: { updates, people: who.size, projects: where.size, ai: aiUpdates, kinds }, bars,
      repos: top(m.repos), commits: top(m.commits), pushes: top(m.pushes), orgs: top(m.orgs),
      people: top(m.people).map(([l, n]) => [l, n, avatar.get(l) || '']), peopleCommits: top(m.peopleCommits).map(([l, n]) => [l, n, avatar.get(l) || '']),
      reviewers: top(m.reviewers).map(([l, n]) => [l, n, avatar.get(l) || '']), merged: top(m.merged).map(([l, n]) => [l, n, avatar.get(l) || '']), ai: top(m.ai).map(([l, n]) => [l, n, avatar.get(l) || '']), operators: top(m.operators).map(([l, n]) => [l, n, avatar.get(l) || '']),
    }
  }
  return out
}
// what the share cards need, without building the whole page state: highlights (kept a minute), a group, a person
let hlCache = null
export { earnedBy }
export function momentumNow() {
  const followed = followedNow(Date.now())
  return momentum(state.events.filter((e) => followed(e.repo)))
}
export function highlightsNow() {
  const now = Date.now()
  if (hlCache && now - hlCache.at < 60e3) return hlCache.v
  const followed = followedNow(now)
  hlCache = { at: now, v: leaders(state.events.filter((e) => followed(e.repo)), now) }
  return hlCache.v
}
export const groupOf = (full) => state.repos[full]?.group || full.split('/')[0]
// one project's last 7 days, for its badge: updates and people, or null when it is not followed
export function repoWeek(name) {
  const now = Date.now()
  if (!followedNow(now)(name)) return null
  const from = new Date(now - 7 * DAY).toISOString(), who = new Set()
  let updates = 0
  for (const e of state.events) if (!e.bot && e.repo === name && e.at >= from) { updates++; who.add(e.actor) }
  return { updates, people: who.size }
}
// dated facts about one person for their card (their own work, never a score): the month of their first commit seen
// here, the months they committed in out of the last 12, reviews and accepted pull requests in the last 30 days, the
// last release. Nothing for an AI account
export function personMarks(login) {
  if (isAI(login)) return { login, ai: true, marks: [] }
  const key = String(login).toLowerCase(), now = Date.now(), marks = []
  const h = personHistory(login)
  if (h) { marks.push({ id: 'since', month: h.since }); if (h.active) marks.push({ id: 'active', n: h.active, of: 12 }) }
  let reviews = 0, merged = 0, release = ''
  for (const e of state.events) {
    if (e.bot && e.kind !== 'release') continue
    if (e.actor.toLowerCase() !== key || Date.parse(e.at) < now - MONTH) continue
    if (e.kind === 'review') reviews++
    if (e.kind === 'pr_merged') merged++
    if (e.kind === 'release' && e.at > release) release = e.at
  }
  if (reviews >= 5) marks.push({ id: 'reviewer', n: reviews })
  if (merged >= 1) marks.push({ id: 'merged', n: merged })
  if (release) marks.push({ id: 'released', date: release.slice(0, 10) })
  return { login, marks, earned: earnedBy(login) }
}
export function personDetail(login) {
  const now = Date.now(), from = new Date(now - 7 * DAY).toISOString(), key = String(login).toLowerCase()
  const followed = followedNow(now)
  const list = state.events.filter((e) => !e.bot && e.at >= from && e.actor.toLowerCase() === key && followed(e.repo))
  if (!list.length) return null
  const per = new Map(), daily = new Array(7).fill(0)
  let avatar = ''
  for (const e of list) {
    per.set(e.repo, (per.get(e.repo) || 0) + 1)
    const i = Math.floor((Date.parse(e.at) - (now - 7 * DAY)) / DAY); if (i >= 0 && i < 7) daily[i]++
    if (e.avatar) avatar = e.avatar
  }
  return { login: list[0].actor, avatar, updates: list.length, projects: [...per].sort((a, b) => b[1] - a[1]), daily }
}
export function snapshot() {
  const now = Date.now()
  const h1 = new Date(now - 3600e3).toISOString(), d1 = new Date(now - 864e5).toISOString()
  const followed = followedNow(now)
  const ev = state.events.filter((e) => followed(e.repo))
  const human = ev.filter((e) => !e.bot)
  const humanDay = human.filter((e) => e.at >= d1)
  const count = (arr, key) => arr.reduce((m, e) => { for (const k of [].concat(e[key])) m[k] = (m[k] || 0) + 1; return m }, {})
  const per = {}
  for (const e of ev) {
    const p = per[e.repo] || (per[e.repo] = { n: 0, n24: 0, b24: 0, last: null, lastBot: null })
    if (e.bot) { if (e.at >= d1) p.b24++; if (!p.lastBot || e.at > p.lastBot.at) p.lastBot = e; continue }
    p.n++; if (e.at >= d1) p.n24++
    if (!p.last || e.at > p.last.at) p.last = e
  }
  const all = [...new Set([...Object.keys(per), ...(state.orgRepos || []), ...pollSet()])].filter(followed)
  const repos = all.map((full) => {
    const r = state.repos[full]
    const a = per[full]
    return {
      name: full, group: r.group, desc: r.desc || '', stars: r.stars || 0, lang: r.lang || '', n: a ? a.n : 0, n24: a ? a.n24 : 0, b24: a ? a.b24 : 0,
      lastAt: a?.last ? a.last.at : null, lastKind: a?.last ? a.last.kind : null, lastBotAt: a?.lastBot ? a.lastBot.at : null, pushedAt: r.pushedAt || null, tags: tagsFor(r, ''),
      createdAt: r.createdAt || null, isNew: !!r.createdAt && now - Date.parse(r.createdAt) < NEW_DAYS * DAY,
      onchain: !!onchainOf(full),
    }
  })
  const groupNames = [...new Set(repos.map((r) => r.group))]
  markGroups(groupNames, now)
  const groups = groupNames.map((g) => ({ name: g, repos: repos.filter((r) => r.group === g).length, isNew: g !== 'builders' && !!state.groupsSeen && now - (state.groupsSeen[g] ?? now) < NEW_DAYS * DAY && g in state.groupsSeen }))
  return {
    now: new Date(now).toISOString(), keepDays: POLL.keepDays, owners: OWNERS.map((o) => o.n),
    stats: {
      hour: human.filter((e) => e.at >= h1).length, day: humanDay.length, bots24: ev.filter((e) => e.bot && e.at >= d1).length,
      activeRepos24: repos.filter((r) => r.n24).length, tracked: repos.length, builders: repos.filter((r) => r.group === 'builders').length,
      perTag: count(humanDay, 'tags'), perKind: count(humanDay, 'kind'),
    },
    repos, groups,
    leaders: leaders(ev, now),
    news: news(now),
    trends: trends(knownRepos()), rhythm: rhythm(),
    events: human.slice(-150).reverse().map(({ shas, ...e }) => e),
    // the last 24 hours, oldest first, for the replay and the timeline
    day: ev.filter((e) => e.at >= d1).map((e) => ({ at: e.at, kind: e.kind, repo: e.repo, actor: e.actor, title: (e.title || '').slice(0, 90), bot: !!e.bot })),
    // the last 7 days in compact rows for the 3D page: [unix seconds, kind, repo index, actor index, bot, title, commits]
    history: compactHistory(ev.filter((e) => e.at >= new Date(now - 7 * 864e5).toISOString()), repos),
    limits: { core: limits.core, search: limits.search },
  }
}
export const KIND_LIST = ['push', 'pr_open', 'pr_merged', 'pr_closed', 'issue_open', 'issue_closed', 'comment', 'review', 'release', 'repo', 'star', 'fork', 'branch', 'tag']
function compactHistory(list, repos) {
  const repoIdx = new Map(repos.map((r, i) => [r.name, i]))
  const actors = [], actorIdx = new Map()
  const rows = []
  for (const e of list) {
    if (!actorIdx.has(e.actor)) { actorIdx.set(e.actor, actors.length); actors.push([e.actor, e.avatar || '', isAI(e.actor) ? 'ai' : isOperator(e.actor) ? 'op' : '']) }
    else if (e.avatar && !actors[actorIdx.get(e.actor)][1]) actors[actorIdx.get(e.actor)][1] = e.avatar
    rows.push([Math.floor(Date.parse(e.at) / 1000), KIND_LIST.indexOf(e.kind), repoIdx.has(e.repo) ? repoIdx.get(e.repo) : -1, actorIdx.get(e.actor), e.bot ? 1 : 0, e.bot ? '' : (e.title || '').slice(0, 80), e.commits || 0])
  }
  return { kinds: KIND_LIST, actors, rows }
}

// GitHub names a repository in any case, so "owner/repo" finds "Owner/Repo"; the answer says the spelling kept
// here (asked by CKBdapps, ckb-pulse#1)
function storedName(name) {
  if (state.repos[name]) return name
  const lower = name.toLowerCase()
  return Object.keys(state.repos).find((k) => k.toLowerCase() === lower) || name
}

// one repository in detail, from what is already stored (no GitHub call): daily activity, people, latest events
export function repoDetail(asked) {
  const name = storedName(asked)
  if (!followedNow(Date.now())(name)) return null
  const r = state.repos[name]
  const list = state.events.filter((e) => e.repo === name)
  const days = 30, start = Date.now() - days * 864e5
  const people = new Array(days).fill(0), bots = new Array(days).fill(0)
  const who = new Map()
  for (const e of list) {
    const i = Math.floor((Date.parse(e.at) - start) / 864e5)
    if (i >= 0 && i < days) (e.bot ? bots : people)[i]++
    if (!e.bot) { const w = who.get(e.actor) || { login: e.actor, avatar: e.avatar || '', n: 0, commits: 0 }; w.n++; if (e.kind === 'push') w.commits += e.commits || 1; if (e.avatar) w.avatar = e.avatar; who.set(e.actor, w) }
  }
  return {
    name, url: `https://github.com/${name}`, group: r.group, desc: r.desc || '', stars: r.stars || 0, lang: r.lang || '', topics: r.topics || [], pushedAt: r.pushedAt || null, createdAt: r.createdAt || null,
    daily: { days, people, bots },
    months: repoMonths(name),
    onchain: onchainOf(name),
    contributors: [...who.values()].sort((a, b) => b.n - a.n).slice(0, 12),
    events: list.filter((e) => !e.bot).slice(-40).reverse().map((e) => ({ at: e.at, kind: e.kind, actor: e.actor, avatar: e.avatar || '', title: e.title, url: e.url, ref: e.ref, commits: e.commits || 0 })),
  }
}

// for the MCP tools (mcp.mjs): the followed projects over the kept days, one person's profile over the same days, the
// people at work in a set of projects, and the latest updates. People only, read from what is stored (no GitHub call)
const keptFrom = (now) => new Date(now - POLL.keepDays * DAY).toISOString()
export function projectsNow() {
  const now = Date.now(), followed = followedNow(now), from = keptFrom(now), per = new Map()
  for (const e of state.events) {
    if (e.bot || e.at < from || !followed(e.repo)) continue
    const p = per.get(e.repo) || { updates: 0, commits: 0, people: new Set(), lastAt: null }
    p.updates++; if (e.kind === 'push') p.commits += e.commits || 1
    p.people.add(e.actor); if (!p.lastAt || e.at > p.lastAt) p.lastAt = e.at
    per.set(e.repo, p)
  }
  const all = [...new Set([...per.keys(), ...(state.orgRepos || []), ...pollSet()])].filter((f) => state.repos[f] && followed(f))
  return all.map((full) => {
    const r = state.repos[full], a = per.get(full)
    return { name: full, group: r.group, desc: r.desc || '', lang: r.lang || '', stars: r.stars || 0, topics: r.topics || [], tags: tagsFor(r, ''), updates: a?.updates || 0, commits: a?.commits || 0, people: a?.people.size || 0, lastAt: a?.lastAt || null }
  })
}
export function personProfile(login) {
  const now = Date.now(), followed = followedNow(now), from = keptFrom(now), key = String(login).toLowerCase()
  const list = state.events.filter((e) => !e.bot && e.at >= from && e.actor.toLowerCase() === key && followed(e.repo))
  if (!list.length) return null
  const projects = new Map(), areas = {}, languages = {}, kinds = {}
  let avatar = '', firstAt = list[0].at, lastAt = list[0].at
  for (const e of list) {
    const p = projects.get(e.repo) || { name: e.repo, updates: 0, commits: 0, lastAt: null }
    p.updates++; if (e.kind === 'push') p.commits += e.commits || 1; if (!p.lastAt || e.at > p.lastAt) p.lastAt = e.at
    projects.set(e.repo, p)
    kinds[e.kind] = (kinds[e.kind] || 0) + 1
    if (e.avatar) avatar = e.avatar
    if (e.at < firstAt) firstAt = e.at
    if (e.at > lastAt) lastAt = e.at
  }
  // the areas and languages of the projects a person works on, weighted by their updates there
  for (const p of projects.values()) {
    const r = state.repos[p.name] || { name: p.name }
    for (const t of tagsFor(r, '')) areas[t] = (areas[t] || 0) + p.updates
    if (r.lang) languages[r.lang] = (languages[r.lang] || 0) + p.updates
  }
  return { login: list[0].actor, avatar, days: POLL.keepDays, updates: list.length, firstAt, lastAt, projects: [...projects.values()].sort((a, b) => b.updates - a.updates || a.name.localeCompare(b.name)), areas, languages, kinds }
}
export function peopleIn(match, limit = 15) {
  const now = Date.now(), followed = followedNow(now), from = keptFrom(now), per = new Map()
  for (const e of state.events) {
    if (e.bot || e.at < from || !followed(e.repo) || !match(e.repo)) continue
    const p = per.get(e.actor) || { login: e.actor, updates: 0, commits: 0, projects: new Map() }
    p.updates++; if (e.kind === 'push') p.commits += e.commits || 1
    p.projects.set(e.repo, (p.projects.get(e.repo) || 0) + 1)
    per.set(e.actor, p)
  }
  return [...per.values()].sort((a, b) => b.updates - a.updates || a.login.localeCompare(b.login)).slice(0, limit)
    .map((p) => ({ login: p.login, updates: p.updates, commits: p.commits, projects: [...p.projects].sort((a, b) => b[1] - a[1]).map(([name, updates]) => ({ name, updates })) }))
}
export function latestUpdates({ repo = '', actor = '', limit = 20 } = {}) {
  // newest first by time: a commit read late can be stored after newer events
  const followed = followedNow(Date.now()), r = repo.toLowerCase(), a = actor.toLowerCase()
  return state.events.filter((e) => !e.bot && followed(e.repo) && (!r || e.repo.toLowerCase() === r) && (!a || e.actor.toLowerCase() === a))
    .sort((x, y) => y.at.localeCompare(x.at)).slice(0, limit)
    .map((e) => ({ at: e.at, kind: e.kind, repo: e.repo, actor: e.actor, title: e.title || '', url: e.url || '', commits: e.commits || 0 }))
}
