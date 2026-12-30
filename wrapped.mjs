// Wrapped: one person's year on CKB, and the year of the whole ecosystem, for December and January.
// His "Sim" of 2026-11-29 opened this one exception to "no page per person": a page shows only when someone asks for a
// login, it is never in the sitemap and says noindex. Everything comes from what Pulse already keeps: commits per week
// from GitHub's contributor statistics (history.mjs, the whole year), the marks a person earned (awards.mjs), the
// libraries the projects use (impact.mjs) and the lessons whose fix came from those projects. Commits are work, not
// worth: the page says so, as /compare does. No streaks: a quiet week takes nothing away.
import { words } from './cards.mjs'
import { today } from './public/menu.js'
import { CSS, pageFoot, pageBar, menuHead, menuScript, crumbs } from './digest.mjs'

const LOCALE = { en: 'en-US', pt: 'pt-PT', zh: 'zh-CN' }
const n = (v, lang) => Number(v).toLocaleString(LOCALE[lang] || 'en-US')
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
const short = (name) => String(name || '').split('/').pop()

// the year a Wrapped is about: this year, and last year until the end of January (its badge opens on the 8th, badges.mjs)
export const wrappedYear = (now = Date.now()) => { const d = new Date(now); return d.getUTCMonth() === 0 ? d.getUTCFullYear() - 1 : d.getUTCFullYear() }

const WR = {
  en: {
    nav: 'Wrapped', title: 'Your {year} on CKB', lead: 'Type a GitHub login and see a year of building on CKB: commits, projects, months, marks.', card: 'Type a GitHub login, see your year on CKB',
    login: 'GitHub login', go: 'Show my year', unknown: 'No commits by @{login} in the projects Pulse follows in {year}.',
    unknownHelp: 'Pulse counts commits to public CKB projects it follows. Check the spelling, or add a project from the menu.',
    hero: '{year} on CKB', commits: 'commits to CKB projects', weeks: 'Active in {n} of {of} weeks', best: 'Busiest month: {month}',
    projects: 'Where you built', more: 'and {n} more', libs: 'Built with', libsNone: 'None of the libraries Pulse reads, in these projects.',
    top: 'Among the top {p}% by commits', one: 'One of {n} people who built CKB in {year}', place: '{rank} of {n} by commits',
    arrived: 'Arrived on CKB in {month}', since: 'On CKB since {month}', marks: 'Marks earned in {year}', lessons: '{n} lessons came from fixes in your projects',
    lesson1: '1 lesson came from a fix in your projects', eco: 'CKB in {year}', ecoPeople: 'people committed',
    ecoFresh: 'made their first commit', ecoCommits: 'commits', ecoRepos: 'projects with work', ecoMonths: 'People committing, month by month',
    another: "See someone else's year", note: 'Public commits on GitHub to the projects Pulse follows, counted by week. More commits is more work, not better work. Until {day}.',
    ai: 'AI account: left out of the places of others.', mk_since: 'First month with commits', mk_months6: 'Sixth month with commits', mk_merged: 'First pull request merged',
    badge: 'Is this you?', badgeHelp: 'Your year can go to your CKB wallet as a badge. You pay nothing.', badgeGo: 'Get your badge',
    wk: 'active weeks', months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
  },
  pt: {
    nav: 'Wrapped', title: 'O teu {year} na CKB', lead: 'Escreve um login do GitHub e vê um ano a construir na CKB: commits, projetos, meses, marcas.', card: 'Escreve um login do GitHub, vê o teu ano na CKB',
    login: 'Login do GitHub', go: 'Ver o meu ano', unknown: 'Não há commits de @{login} nos projetos que o Pulse segue em {year}.',
    unknownHelp: 'O Pulse conta commits em projetos CKB públicos que segue. Vê se está bem escrito, ou junta um projeto pelo menu.',
    hero: '{year} na CKB', commits: 'commits em projetos CKB', weeks: 'Ativo em {n} de {of} semanas', best: 'Mês mais forte: {month}',
    projects: 'Onde construíste', more: 'e mais {n}', libs: 'Construído com', libsNone: 'Nenhuma das bibliotecas que o Pulse lê, nestes projetos.',
    top: 'Entre os {p}% com mais commits', one: 'Uma das {n} pessoas que construíram a CKB em {year}', place: '{rank} de {n} por commits',
    arrived: 'Chegaste à CKB em {month}', since: 'Na CKB desde {month}', marks: 'Marcas ganhas em {year}', lessons: '{n} lições nasceram de correções nos teus projetos',
    lesson1: '1 lição nasceu de uma correção nos teus projetos', eco: 'A CKB em {year}', ecoPeople: 'pessoas fizeram commits',
    ecoFresh: 'fizeram o primeiro commit', ecoCommits: 'commits', ecoRepos: 'projetos com trabalho', ecoMonths: 'Pessoas com commits, mês a mês',
    another: 'Ver o ano de outra pessoa', note: 'Commits públicos no GitHub nos projetos que o Pulse segue, contados por semana. Mais commits é mais trabalho, não melhor trabalho. Até {day}.',
    ai: 'Conta de IA: fica fora dos lugares dos outros.', mk_since: 'Primeiro mês com commits', mk_months6: 'Sexto mês com commits', mk_merged: 'Primeiro pull request aceite',
    badge: 'És tu?', badgeHelp: 'O teu ano pode ir para a tua carteira CKB, em badge. Não pagas nada.', badgeGo: 'Receber o teu badge',
    wk: 'semanas ativas', months: 'jan fev mar abr mai jun jul ago set out nov dez',
  },
  zh: {
    nav: '年度回顾', title: '你在 CKB 的 {year} 年', lead: '输入 GitHub 用户名，查看一年在 CKB 上的构建：提交、项目、月份、标记。', card: '输入 GitHub 用户名，看你在 CKB 的一年',
    login: 'GitHub 用户名', go: '查看我的一年', unknown: '{year} 年在 Pulse 关注的项目中没有 @{login} 的提交。',
    unknownHelp: 'Pulse 统计它关注的公开 CKB 项目中的提交。请检查拼写，或从菜单添加项目。',
    hero: '{year} 年在 CKB', commits: '次提交到 CKB 项目', weeks: '{of} 周中活跃 {n} 周', best: '最忙的月份：{month}',
    projects: '你构建的地方', more: '还有 {n} 个', libs: '使用的库', libsNone: '这些项目中没有 Pulse 读取的库。',
    top: '按提交数位于前 {p}%', one: '{year} 年构建 CKB 的 {n} 人之一', place: '按提交数第 {rank} 名，共 {n} 人',
    arrived: '{month}来到 CKB', since: '自{month}起在 CKB', marks: '{year} 年获得的标记', lessons: '有 {n} 条经验来自你的项目中的修复',
    lesson1: '有 1 条经验来自你的项目中的修复', eco: '{year} 年的 CKB', ecoPeople: '人提交了代码',
    ecoFresh: '人首次提交', ecoCommits: '次提交', ecoRepos: '个项目有工作', ecoMonths: '每月提交代码的人数',
    another: '查看另一个人的一年', note: '统计 GitHub 上 Pulse 关注的项目中的公开提交，按周计算。提交越多表示工作越多，而不是工作越好。截至 {day}。',
    ai: 'AI 账户：不计入其他人的排名。', mk_since: '第一个有提交的月份', mk_months6: '第六个有提交的月份', mk_merged: '第一个被合并的拉取请求',
    badge: '这是你吗？', badgeHelp: '你的这一年可以做成徽章，送到你的 CKB 钱包。不用付费。', badgeGo: '领取你的徽章',
    wk: '活跃周数', months: '1月 2月 3月 4月 5月 6月 7月 8月 9月 10月 11月 12月',
  },
}
export const wr = (lang) => {
  const w = { ...WR.en, ...(WR[lang] || {}) }
  const t = (k, v) => String(w[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v?.[x] ?? '')
  t.month = (m) => { const [y, mm] = String(m).split('-'); const name = w.months.split(' ')[Number(mm) - 1] || m; return lang === 'zh' ? `${y}年${name}` : `${name} ${y}` }
  t.monthOnly = (i) => w.months.split(' ')[i]
  return t
}

/** Everything one person's page shows, from the parts Pulse keeps. Null when the year has no commit by them. */
export function wrappedOf({ year, py, marks = [], impact = null, libs = [], lessons = [], ai = false }) {
  if (!py) return null
  const names = new Set(py.repos.map((r) => r.name.toLowerCase()))
  const used = libs.map((l) => ({ id: l.id, name: l.name, n: (impact?.libs?.[l.id] || []).filter((p) => names.has(String(p.repo).toLowerCase())).length })).filter((l) => l.n).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  const fromMine = lessons.filter((l) => (l.sources || []).some((s) => names.has(String(s.repo || '').toLowerCase())))
  const best = py.months.reduce((b, v, i) => (v > py.months[b] ? i : b), 0)
  const share = py.people ? Math.ceil((py.rank / py.people) * 100) : 100
  return {
    login: py.login, year, commits: py.commits, weeks: py.weeks, months: py.months, best, repos: py.repos,
    libs: used.slice(0, 4), lessons: fromMine.length, marks: marks.filter((m) => String(m.date).startsWith(String(year))),
    since: py.since, arrived: String(py.since || '').startsWith(String(year)), rank: py.rank, people: py.people, top: share <= 50 ? Math.max(1, share) : null, ai,
  }
}

// weeks in the year so far (a finished year has 52)
export const weeksOf = (year, now) => { const y = new Date(now).getUTCFullYear(); if (year < y) return 52; const start = Date.UTC(year, 0, 1); return Math.max(1, Math.min(52, Math.ceil((now - start) / (7 * 864e5)))) }

// twelve columns, the busiest one in the signal colour; values in the hover title and in the text under it
function monthBars(t, values, hi = -1) {
  const W = 600, H = 150, max = Math.max(1, ...values), bw = W / 12
  const bars = values.map((v, i) => {
    const h = v ? Math.max(4, (v / max) * (H - 8)) : 2, x = i * bw + 3, w = bw - 6
    return `<g><title>${esc(t.monthOnly(i))}: ${v}</title><rect x="${x}" y="0" width="${w}" height="${H}" fill="transparent"/><rect x="${x}" y="${H - h}" width="${w}" height="${h}" class="${i === hi ? 'hi' : v ? 'on' : 'off'}"/></g>`
  }).join('')
  const ticks = values.map((_, i) => `<text x="${i * bw + bw / 2}" y="${H + 22}" text-anchor="middle" class="ax">${esc(t.monthOnly(i).slice(0, 3))}</text>`).join('')
  return `<svg class="months" viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="${esc(values.map((v, i) => `${t.monthOnly(i)} ${v}`).join(', '))}">${bars}${ticks}</svg>`
}

const WR_CSS = `main{max-width:760px}
.wr{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;margin:18px 0}
.slide{background:var(--surface);border:1px solid var(--edge);padding:26px 22px;display:flex;flex-direction:column;justify-content:center;gap:10px}
.slide.first{min-height:42vh}.slide .k{font:500 12px var(--font-num,monospace);letter-spacing:.12em;text-transform:uppercase;color:var(--mut)}
.slide .big{font:800 clamp(64px,18vw,128px)/0.95 var(--font-ui,system-ui,sans-serif);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.slide .mid{font:800 clamp(30px,7.5vw,48px)/1.08 var(--font-ui,system-ui,sans-serif);letter-spacing:-.02em}
.slide p{margin:0;color:var(--mut);font-size:17px}.slide .dot{color:var(--signal-text)}
.who{display:flex;align-items:center;gap:14px}.who img{width:64px;height:64px;border-radius:50%;border:2px solid var(--fg)}.who b{font:700 22px var(--font-ui,system-ui,sans-serif)}
ol.top{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:10px}ol.top li{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--edge-soft);padding:0 0 8px;font-size:19px}
ol.top a{color:var(--fg);font-weight:700;overflow-wrap:anywhere}ol.top small{display:block;color:var(--mut);font-size:13px;font-weight:400}ol.top span{font-family:var(--font-num,monospace);color:var(--mut);white-space:nowrap}
ul.chips{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:8px}ul.chips li{border:1px solid var(--fg);padding:8px 12px;font-weight:700}
svg.months{width:100%;height:auto;display:block;margin-top:8px}svg .on{fill:var(--fg)}svg .off{fill:var(--edge)}svg .hi{fill:var(--signal)}svg .ax{fill:var(--mut);font:15px var(--font-num,monospace)}
.nums{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}.nums b{display:block;font:800 clamp(30px,8vw,46px)/1.1 var(--font-ui,system-ui,sans-serif);font-variant-numeric:tabular-nums}.nums span{color:var(--mut);font-size:15px}
form.wrf{display:grid;gap:10px;margin:12px 0}form.wrf label{display:grid;gap:4px;font:500 11px var(--font-num,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--mut)}
form.wrf input{font:16px var(--font-ui,system-ui,sans-serif);padding:11px 12px;min-height:44px;box-sizing:border-box;background:var(--bg);color:var(--fg);border:1px solid var(--edge);width:100%}
form.wrf button{justify-self:start;min-height:44px;padding:0 22px;border:0;background:var(--fg);color:var(--ink);font:700 15px var(--font-ui,system-ui,sans-serif);cursor:pointer}
@media (min-width:640px){form.wrf{grid-template-columns:1fr auto;align-items:end}.nums{grid-template-columns:repeat(4,1fr)}}
.sub{color:var(--mut);font-size:14px}`

export function shell({ lang, base, url, here, title, desc, img, share, body, head = '', current = 'wrapped' }) {
  const t = words(lang)
  const og = [['og:type', 'website'], ['og:site_name', 'CKB Pulse'], ['og:title', title], ['og:description', desc], ...(img ? [['og:image', img], ['og:image:width', '1200'], ['og:image:height', '630']] : [])]
    .map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('') + (img ? `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(img)}">` : '')
  return `<!doctype html><html lang="${lang === 'zh' ? 'zh-CN' : lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">${og}
${menuHead(base)}<style>${CSS}${WR_CSS}</style>${head}</head><body><main>
${pageBar(t, { base, lang, current, here, share })}
${body}
${pageFoot(t, url)}
</main>${menuScript(base)}</body></html>`
}

const form = (w, base, lang, value = '') => `<form class="wrf" method="get" action="${esc(base)}/wrapped"><input type="hidden" name="lang" value="${lang}"><label>${esc(w('login'))}<input name="login" value="${esc(value)}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="octocat" required maxlength="39"></label><button type="submit">${esc(w('go'))}</button></form>`

function ecoSlide(w, eco, lang) {
  const best = eco.devs.reduce((b, v, i) => (v > eco.devs[b] ? i : b), 0)
  return `<section class="slide"><span class="k">${esc(w('eco', { year: eco.year }))}</span>
<div class="nums"><div><b>${n(eco.people, lang)}</b><span>${esc(w('ecoPeople'))}</span></div><div><b>${eco.fresh}</b><span>${esc(w('ecoFresh'))}</span></div><div><b>${n(eco.commits, lang)}</b><span>${esc(w('ecoCommits'))}</span></div><div><b>${eco.repos}</b><span>${esc(w('ecoRepos'))}</span></div></div>
<p>${esc(w('ecoMonths'))}</p>${monthBars(w, eco.devs, best)}</section>`
}

/** /wrapped: the form, and the year of the whole ecosystem. */
export function wrappedHome({ lang, base, url, eco, asked = '', now = Date.now() }) {
  const w = wr(lang), t = words(lang), title = `CKB Pulse · ${w('title', { year: eco.year })}`
  const miss = asked ? `<p class="sub"><b>${esc(w('unknown', { login: asked, year: eco.year }))}</b><br>${esc(w('unknownHelp'))}</p>` : ''
  const body = `${crumbs(t, { base, lang, trail: [[w('nav'), null]] })}
<header class="hero"><span class="eyebrow">${esc(w('nav'))}</span><h1>${esc(w('title', { year: eco.year }))}</h1><p class="lede">${esc(w('lead'))}</p></header>
${form(w, base, lang, asked)}${miss}
<div class="wr">${ecoSlide(w, eco, lang)}</div>
<p class="sub">${esc(w('note', { day: new Date(now).toISOString().slice(0, 10) }))}</p>`
  return shell({ lang, base, url, here: '/wrapped', title, desc: w('lead'), img: `${base}/og/wrapped.png?lang=${lang}&y=${eco.year}`, share: { url: `${url}?lang=${lang}&d=${today()}`, title }, body })
}

/** /wrapped/<login>: one person's year, slide by slide, then the ecosystem's. */
export function wrappedPage({ lang, base, url, x, eco, avatar = '', badge = false, now = Date.now() }) {
  const w = wr(lang), t = words(lang), title = `${x.login} · ${w('hero', { year: x.year })} · CKB Pulse`
  const desc = `${x.commits} ${w('commits')} · ${w('weeks', { n: x.weeks, of: weeksOf(x.year, now) })}`
  const repo = (r) => `<li><div><a href="${esc(base)}/project/${r.name.split('/').map(encodeURIComponent).join('/')}?lang=${lang}">${esc(short(r.name))}</a><small>${esc(r.name.split('/')[0])}</small></div><span>${r.commits}</span></li>`
  const top = x.repos.slice(0, 3).map(repo).join('') + (x.repos.length > 3 ? `<li><span>${esc(w('more', { n: x.repos.length - 3 }))}</span></li>` : '')
  const place = x.ai ? w('ai') : x.top ? w('top', { p: x.top }) : w('one', { n: x.people, year: x.year })
  const slides = [
    `<section class="slide first"><div class="who">${avatar ? `<img src="${esc(avatar)}" alt="" width="64" height="64">` : ''}<b>@${esc(x.login)}</b></div><span class="k">${esc(w('hero', { year: x.year }))}</span><div class="big">${n(x.commits, lang)}</div><p>${esc(w('commits'))}</p></section>`,
    `<section class="slide"><div class="mid">${esc(w('weeks', { n: x.weeks, of: weeksOf(x.year, now) }))}</div><p>${esc(w('best', { month: w.monthOnly(x.best) }))}</p>${monthBars(w, x.months, x.best)}</section>`,
    `<section class="slide"><span class="k">${esc(w('projects'))}</span><ol class="top">${top}</ol></section>`,
    `<section class="slide"><span class="k">${esc(w('libs'))}</span>${x.libs.length ? `<ul class="chips">${x.libs.map((l) => `<li>${esc(l.name)}</li>`).join('')}</ul>` : `<p>${esc(w('libsNone'))}</p>`}</section>`,
    `<section class="slide"><div class="mid">${esc(place)}</div>${x.ai ? '' : `<p>${esc(w('place', { rank: x.rank, n: x.people }))}</p>`}<p>${esc(x.arrived ? w('arrived', { month: w.month(x.since) }) : w('since', { month: w.month(x.since) }))}</p></section>`,
  ]
  if (x.marks.length || x.lessons) slides.push(`<section class="slide">${x.marks.length ? `<span class="k">${esc(w('marks', { year: x.year }))}</span><ul class="chips">${x.marks.map((m) => `<li>${esc(w('mk_' + m.id))}</li>`).join('')}</ul>` : ''}${x.lessons ? `<p>${esc(x.lessons === 1 ? w('lesson1') : w('lessons', { n: x.lessons }))}</p>` : ''}</section>`)
  if (badge && !x.ai) slides.push(`<section class="slide"><div class="mid">${esc(w('badge'))}</div><p>${esc(w('badgeHelp'))}</p><p><a href="${esc(base)}/account?lang=${lang}#badge" rel="nofollow">${esc(w('badgeGo'))}</a></p></section>`)
  const here = `/wrapped/${x.login}`, img = `${base}/og/wrapped.png?login=${encodeURIComponent(x.login)}&lang=${lang}&y=${x.year}&c=${x.commits}`
  const body = `${crumbs(t, { base, lang, trail: [[w('nav'), '/wrapped'], [x.login, null]] })}
<div class="wr">${slides.join('\n')}
${ecoSlide(w, eco, lang)}
<section class="slide"><span class="k">${esc(w('another'))}</span>${form(w, base, lang)}</section></div>
<p class="sub">${esc(w('note', { day: new Date(now).toISOString().slice(0, 10) }))}</p>`
  return shell({ lang, base, url, here, title, desc, img, share: { url: `${base}${here}?lang=${lang}&d=${today()}`, title, image: img }, body })
}
