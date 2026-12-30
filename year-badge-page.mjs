// The page of the year badge, /badges/year: prove the login, see the card, say which wallet. One plain form, no script.
import { shell, wr } from './wrapped.mjs'
import { words } from './cards.mjs'
import { crumbs } from './digest.mjs'
import { yearCard } from './year-badge.mjs'
import { opensOn } from './badges.mjs'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const YB = {
  en: {
    title: 'Your {year} on CKB, as a badge', lead: 'The numbers of your year go to your CKB wallet and stay with it. You pay nothing and sign nothing.',
    closed: 'The {year} badge opens on {day}, when the last week is counted.', start: 'Continue with GitHub', startHelp: 'GitHub tells Pulse which account is yours. Pulse asks for no permission and cannot see or change your repositories.',
    address: 'Address of your CKB wallet, on the testnet', get: 'Get my badge', once: 'One badge for each account and year. The numbers and the wallet cannot be changed later, so check the address.',
    pub: 'The badge is public. It does not show your login, but anyone who knows it can check that the badge is yours, and see your wallet.', testnet: 'On the CKB testnet for now: it can be reset.',
    way: 'On its way to your wallet. This page looks again by itself.', dry: 'Trial: nothing is sent.', yours: 'It is yours, number {n}.', tx: 'See the transaction', back: 'See your year',
    none: 'No commits by @{login} in the projects Pulse follows in {year}.', ai: 'This account is counted as an AI account, and these get no badge.', younger: 'This GitHub account is younger than the first commit counted for @{login}. Write to hello@lusocryptolabs.com if that is wrong.',
    e_login: 'GitHub did not confirm the account. Try again.', e_address: 'That is not an address of the CKB testnet. It starts with ckt1.', e_mainnet: 'That is a mainnet address. Use the testnet address of your wallet: it starts with ckt1.', e_wallet: 'That wallet already has a badge of {year}, for another account.',
    commits: 'commits to CKB projects', weeks: 'weeks active', top: 'Top {p}%', no: 'No. {n}', of: 'of {n}', since: 'on CKB since', until: 'until {day}',
  },
  pt: {
    title: 'O teu {year} na CKB, em badge', lead: 'Os números do teu ano vão para a tua carteira CKB e ficam com ela. Não pagas nada e não assinas nada.',
    closed: 'O badge de {year} abre a {day}, quando a última semana estiver contada.', start: 'Continuar com o GitHub', startHelp: 'O GitHub diz ao Pulse qual é a tua conta. O Pulse não pede permissões e não vê nem muda os teus repositórios.',
    address: 'Endereço da tua carteira CKB, na testnet', get: 'Receber o meu badge', once: 'Um badge por conta e por ano. Os números e a carteira não se mudam depois, por isso confere o endereço.',
    pub: 'O badge é público. Não mostra o teu login, mas quem o souber pode confirmar que o badge é teu e ver a tua carteira.', testnet: 'Por agora na testnet da CKB: pode ser apagada.',
    way: 'A caminho da tua carteira. Esta página volta a ver sozinha.', dry: 'Ensaio: nada é enviado.', yours: 'É teu, o número {n}.', tx: 'Ver a transação', back: 'Ver o teu ano',
    none: 'Não há commits de @{login} nos projetos que o Pulse segue em {year}.', ai: 'Esta conta conta como conta de IA, e essas não recebem badge.', younger: 'Esta conta do GitHub é mais nova do que o primeiro commit contado para @{login}. Se estiver errado, escreve para hello@lusocryptolabs.com.',
    e_login: 'O GitHub não confirmou a conta. Tenta outra vez.', e_address: 'Isso não é um endereço da testnet da CKB. Começa por ckt1.', e_mainnet: 'Isso é um endereço da mainnet. Usa o endereço de testnet da tua carteira: começa por ckt1.', e_wallet: 'Essa carteira já tem um badge de {year}, de outra conta.',
    commits: 'commits em projetos CKB', weeks: 'semanas ativas', top: 'Top {p}%', no: 'N.º {n}', of: 'de {n}', since: 'na CKB desde', until: 'até {day}',
  },
  zh: {
    title: '你在 CKB 的 {year} 年，做成徽章', lead: '你这一年的数字会送到你的 CKB 钱包，并一直留在那里。你不用付费，也不用签名。',
    closed: '{year} 年的徽章将在 {day} 开放，那时最后一周已统计完毕。', start: '使用 GitHub 继续', startHelp: 'GitHub 会告诉 Pulse 哪个账户是你的。Pulse 不请求任何权限，看不到也改不了你的仓库。',
    address: '你的 CKB 钱包地址（测试网）', get: '领取我的徽章', once: '每个账户每年一枚。数字和钱包之后不能更改，请核对地址。',
    pub: '徽章是公开的。它不显示你的用户名，但知道用户名的人可以确认徽章属于你，并看到你的钱包。', testnet: '目前在 CKB 测试网上：测试网可能会被重置。',
    way: '正在送往你的钱包。本页会自动刷新。', dry: '试运行：不会发送任何内容。', yours: '它是你的，编号 {n}。', tx: '查看交易', back: '查看你的一年',
    none: '{year} 年在 Pulse 关注的项目中没有 @{login} 的提交。', ai: '此账户被计为 AI 账户，这类账户没有徽章。', younger: '此 GitHub 账户的创建时间晚于 @{login} 的首次提交。如有错误，请写信至 hello@lusocryptolabs.com。',
    e_login: 'GitHub 未能确认账户。请重试。', e_address: '这不是 CKB 测试网地址。测试网地址以 ckt1 开头。', e_mainnet: '这是主网地址。请使用你钱包的测试网地址：以 ckt1 开头。', e_wallet: '该钱包已有另一个账户的 {year} 年徽章。',
    commits: '次提交到 CKB 项目', weeks: '活跃周数', top: '前 {p}%', no: '第 {n} 名', of: '共 {n} 人', since: '开始参与 CKB', until: '截至 {day}',
  },
}
export const yb = (lang) => { const w = { ...YB.en, ...(YB[lang] || {}) }; return (k, v) => String(w[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v?.[x] ?? '') }

const CSS = `.yb-card{max-width:440px}.yb-card svg{display:block;width:100%;height:auto;border-radius:16px}
.slide a.btn,.slide button{align-self:start;display:inline-flex;align-items:center;min-height:44px;padding:0 22px;border:0;background:var(--fg);color:var(--ink);font:700 15px var(--font-ui,system-ui,sans-serif);text-decoration:none;cursor:pointer}
.slide form{display:grid;gap:12px;margin:0;min-width:0}.slide form label{display:grid;gap:6px;font-weight:700}.slide form input{font:15px var(--font-num,monospace);padding:11px 12px;min-height:44px;width:100%;box-sizing:border-box;background:var(--bg);color:var(--fg);border:1px solid var(--edge)}
.slide p.small{font-size:14px}.slide p.err{color:var(--fg);border-left:3px solid var(--signal);padding-left:12px;font-size:16px}`

export function yearBadgePage({ lang, base, year, open, send, who = null, claim = null, content = null, why = '', e = '', address = '' }) {
  const w = yb(lang), t = words(lang), m = wr(lang), v = { year, login: who?.login, day: opensOn(year) }
  const p = (s, cls = '') => `<p${cls && ` class="${cls}"`}>${esc(s)}</p>`
  const err = e ? `<p class="err" role="alert">${esc(w('e_' + e, v))}</p>` : ''
  const cardWords = Object.fromEntries(['commits', 'weeks', 'top', 'no', 'of', 'since', 'until'].map((k) => [k, w(k, { p: '{p}', n: '{n}', day: '{day}' })]).concat([['months', m('months')]]))
  const card = content ? `<div class="yb-card">${yearCard(content, { login: who.login, number: claim?.number ?? 0, words: cardWords })}</div>` : ''
  let body
  if (!open) body = `${err}${p(w('closed', v))}`
  else if (!who) body = `${err}<a class="btn" href="${esc(base)}/badges/start?lang=${lang}" rel="nofollow">${esc(w('start'))}</a>${p(w('startHelp'), 'small')}${p(w('testnet'), 'small')}`
  else if (!content) body = `${err}${p(w(why, v))}`
  else if (claim?.number != null) body = `${card}<div class="mid">${esc(w('yours', { n: claim.number }))}</div>${claim.tx ? `<p><a href="https://testnet.explorer.nervos.org/transaction/${esc(claim.tx)}" rel="noopener">${esc(w('tx'))}</a></p>` : ''}${p(w('testnet'), 'small')}`
  else if (claim) body = `${card}${p(send ? w('way') : w('dry'))}`
  else body = `${card}<form method="post" action="${esc(base)}/badges/year?lang=${lang}">${err}<label>${esc(w('address'))}<input name="address" value="${esc(address)}" placeholder="ckt1…" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="300"${e ? ' aria-invalid="true"' : ''}></label><button type="submit">${esc(w('get'))}</button></form>${p(w('once'), 'small')}${p(w('pub'), 'small')}${p(w('testnet'), 'small')}`
  const title = w('title', v)
  return shell({
    lang, base, url: `${base}/badges/year`, here: '/badges/year', title: `CKB Pulse · ${title}`, desc: w('lead'), share: { url: `${base}/badges/year?lang=${lang}`, title },
    head: `${claim && claim.number == null && send ? '<meta http-equiv="refresh" content="15">' : ''}<style>${CSS}</style>`,
    body: `${crumbs(t, { base, lang, trail: [[m('nav'), '/wrapped'], [title, null]] })}
<header class="hero"><span class="eyebrow">${esc(m('nav'))}</span><h1>${esc(title)}</h1><p class="lede">${esc(w('lead'))}</p></header>
<div class="wr"><section class="slide">${body}</section></div>${who && content ? `<p><a href="${esc(base)}/wrapped/${encodeURIComponent(who.login)}?lang=${lang}">${esc(w('back'))}</a></p>` : ''}`,
  })
}
