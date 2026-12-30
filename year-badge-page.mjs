// The page of the year badge, /badges/year: prove the login, see the card, say which wallet. The wallet needs a script (web/); the rest is plain forms.
import { shell, wr } from './wrapped.mjs'
import { words } from './cards.mjs'
import { crumbs } from './digest.mjs'
import { yearCard } from './year-badge.mjs'
import { opensOn } from './badges.mjs'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const YB = {
  en: {
    title: 'Your {year} on CKB, as a badge', lead: 'The numbers of your year go to your CKB wallet and stay with it. You pay nothing.',
    closed: 'The {year} badge opens on {day}, when the last week is counted.', start: 'Continue with GitHub', startHelp: 'GitHub tells Pulse which account is yours. Pulse asks for no permission and cannot see or change your repositories.',
    get: 'Get my badge',
    testnet: 'On the CKB testnet for now: it can be reset.',
    way: 'On its way to your wallet. This page looks again by itself.', dry: 'Trial: nothing is sent.', yours: 'It is yours, number {n}.', tx: 'See the transaction', back: 'See your year',
    none: 'No commits by @{login} in the projects Pulse follows in {year}.', ai: 'This account is counted as an AI account, and these get no badge.', younger: 'This GitHub account is younger than the first commit counted for @{login}. Write to hello@lusocryptolabs.com if that is wrong.',
    e_login: 'GitHub did not confirm the account. Try again.',
    commits: 'commits to CKB projects', weeks: 'weeks active', top: 'Top {p}%', no: 'No. {n}', of: 'of {n}', since: 'on CKB since', until: 'until {day}',
    link: 'Connect my wallet', linkHelp: 'You prove the wallet is yours by signing a message. It is free, nothing goes on the chain, and Pulse shows the link to nobody.', enter: 'Enter with my wallet', enterHelp: 'For a wallet you have linked before.', wallet: 'Your wallet: {a}', unlink: 'Unlink it', needgit: 'No wallet is linked to this account. Enter with GitHub to link one.',
    pubh: 'Before you ask for it', pub: 'The badge is public and cannot be hidden later. GitHub logins are public too, so anyone can find out that this wallet is yours, and see what is in it. If you do not want that, link a wallet you keep only for this.', once: 'One badge for each account and year. The numbers cannot be changed later.',
    loading: 'One moment.', choosing: 'Choose your wallet.', preparing: 'Preparing the message.', sign: 'Sign the message', free: 'Ready. The next tap opens your wallet to sign. It is free.', signing: 'Go on in your wallet.', checking: 'Checking the signature.', js: 'Connecting a wallet needs JavaScript.', e_address: 'That wallet did not give an address of the CKB testnet.',
    e_mainnet: 'That wallet is on the mainnet. Change it to the testnet and try again.', e_taken: 'That wallet is linked to another GitHub account, or has its badge.', e_unknown: 'That wallet is not linked yet. Enter with GitHub the first time.', e_proof: 'The signature did not prove the wallet. Try again.', e_busy: 'The wallet could not be checked now. Try again in a minute.', e_wallet: 'The wallet did not finish. Try again.', e_origin: 'Open this page again and try.',
  },
  pt: {
    title: 'O teu {year} na CKB, em badge', lead: 'Os números do teu ano vão para a tua carteira CKB e ficam com ela. Não pagas nada.',
    closed: 'O badge de {year} abre a {day}, quando a última semana estiver contada.', start: 'Continuar com o GitHub', startHelp: 'O GitHub diz ao Pulse qual é a tua conta. O Pulse não pede permissões e não vê nem muda os teus repositórios.',
    get: 'Receber o meu badge',
    testnet: 'Por agora na testnet da CKB: pode ser apagada.',
    way: 'A caminho da tua carteira. Esta página volta a ver sozinha.', dry: 'Ensaio: nada é enviado.', yours: 'É teu, o número {n}.', tx: 'Ver a transação', back: 'Ver o teu ano',
    none: 'Não há commits de @{login} nos projetos que o Pulse segue em {year}.', ai: 'Esta conta conta como conta de IA, e essas não recebem badge.', younger: 'Esta conta do GitHub é mais nova do que o primeiro commit contado para @{login}. Se estiver errado, escreve para hello@lusocryptolabs.com.',
    e_login: 'O GitHub não confirmou a conta. Tenta outra vez.',
    commits: 'commits em projetos CKB', weeks: 'semanas ativas', top: 'Top {p}%', no: 'N.º {n}', of: 'de {n}', since: 'na CKB desde', until: 'até {day}',
    link: 'Ligar a minha carteira', linkHelp: 'Provas que a carteira é tua ao assinar uma mensagem. É grátis, nada vai para a chain, e o Pulse não mostra a ligação a ninguém.', enter: 'Entrar com a minha carteira', enterHelp: 'Para uma carteira que já ligaste.', wallet: 'A tua carteira: {a}', unlink: 'Desligar', needgit: 'Esta conta não tem carteira ligada. Entra com o GitHub para ligares uma.',
    pubh: 'Antes de o pedires', pub: 'O badge é público e não se pode esconder depois. Os logins do GitHub também são públicos, por isso qualquer pessoa pode descobrir que esta carteira é tua e ver o que lá está. Se não queres isso, liga uma carteira que uses só para isto.', once: 'Um badge por conta e por ano. Os números não se mudam depois.',
    loading: 'Um momento.', choosing: 'Escolhe a tua carteira.', preparing: 'A preparar a mensagem.', sign: 'Assinar a mensagem', free: 'Pronto. O próximo toque abre a tua carteira para assinares. É grátis.', signing: 'Continua na tua carteira.', checking: 'A confirmar a assinatura.', js: 'Para ligar uma carteira é preciso JavaScript.', e_address: 'Essa carteira não deu um endereço da testnet da CKB.',
    e_mainnet: 'Essa carteira está na mainnet. Muda-a para a testnet e tenta outra vez.', e_taken: 'Essa carteira está ligada a outra conta do GitHub, ou já tem o badge dela.', e_unknown: 'Essa carteira ainda não está ligada. Da primeira vez, entra com o GitHub.', e_proof: 'A assinatura não provou a carteira. Tenta outra vez.', e_busy: 'Não foi possível confirmar a carteira agora. Tenta daqui a um minuto.', e_wallet: 'A carteira não acabou. Tenta outra vez.', e_origin: 'Abre esta página de novo e tenta.',
  },
  zh: {
    title: '你在 CKB 的 {year} 年，做成徽章', lead: '你这一年的数字会送到你的 CKB 钱包，并一直留在那里。你不用付费。',
    closed: '{year} 年的徽章将在 {day} 开放，那时最后一周已统计完毕。', start: '使用 GitHub 继续', startHelp: 'GitHub 会告诉 Pulse 哪个账户是你的。Pulse 不请求任何权限，看不到也改不了你的仓库。',
    get: '领取我的徽章',
    testnet: '目前在 CKB 测试网上：测试网可能会被重置。',
    way: '正在送往你的钱包。本页会自动刷新。', dry: '试运行：不会发送任何内容。', yours: '它是你的，编号 {n}。', tx: '查看交易', back: '查看你的一年',
    none: '{year} 年在 Pulse 关注的项目中没有 @{login} 的提交。', ai: '此账户被计为 AI 账户，这类账户没有徽章。', younger: '此 GitHub 账户的创建时间晚于 @{login} 的首次提交。如有错误，请写信至 hello@lusocryptolabs.com。',
    e_login: 'GitHub 未能确认账户。请重试。',
    commits: '次提交到 CKB 项目', weeks: '活跃周数', top: '前 {p}%', no: '第 {n} 名', of: '共 {n} 人', since: '开始参与 CKB', until: '截至 {day}',
    link: '连接我的钱包', linkHelp: '通过签署一条消息证明钱包是你的。免费，不会上链，Pulse 也不会向任何人显示这一关联。', enter: '用我的钱包登录', enterHelp: '适用于你之前关联过的钱包。', wallet: '你的钱包：{a}', unlink: '取消关联', needgit: '此账户没有关联钱包。请使用 GitHub 登录后关联。',
    pubh: '领取之前', pub: '徽章是公开的，之后无法隐藏。GitHub 用户名也是公开的，因此任何人都可以查出这个钱包是你的，并看到其中的资产。如果你不希望这样，请关联一个专门用于此的钱包。', once: '每个账户每年一枚。数字之后不能更改。',
    loading: '请稍候。', choosing: '选择你的钱包。', preparing: '正在准备消息。', sign: '签署消息', free: '已就绪。再点一次将打开钱包进行签名。免费。', signing: '请在钱包中继续。', checking: '正在验证签名。', js: '连接钱包需要 JavaScript。', e_address: '该钱包没有给出 CKB 测试网地址。',
    e_mainnet: '该钱包处于主网。请切换到测试网后重试。', e_taken: '该钱包已关联另一个 GitHub 账户，或已有徽章。', e_unknown: '该钱包尚未关联。首次请使用 GitHub 登录。', e_proof: '签名未能证明钱包归属。请重试。', e_busy: '现在无法验证钱包。请一分钟后重试。', e_wallet: '钱包未完成操作。请重试。', e_origin: '请重新打开本页再试。',
  },
}
export const yb = (lang) => { const w = { ...YB.en, ...(YB[lang] || {}) }; return (k, v) => String(w[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v?.[x] ?? '') }

const CSS = `.yb-card{max-width:440px}.yb-card svg{display:block;width:100%;height:auto;border-radius:16px}
.slide a.btn,.slide button{align-self:start;display:inline-flex;align-items:center;min-height:44px;padding:0 22px;border:0;background:var(--fg);color:var(--ink);font:700 15px var(--font-ui,system-ui,sans-serif);text-decoration:none;cursor:pointer}
.slide button.quiet{background:none;color:var(--fg);border:1px solid var(--edge)}.slide button[hidden]{display:none}.slide button:disabled{opacity:.6}.slide form{margin:0}.slide form.mine{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.slide form.mine span{font:14px var(--font-num,monospace);overflow-wrap:anywhere}
.slide #again{display:grid;gap:inherit}.slide #again[hidden]{display:none}
.slide p.small{font-size:14px}.slide p.err{color:var(--fg);border-left:3px solid var(--signal);padding-left:12px;font-size:16px}`

export function yearBadgePage({ lang, base, year, open, send, build = '', who = null, linked = null, claim = null, content = null, why = '', e = '' }) {
  const w = yb(lang), t = words(lang), m = wr(lang), v = { year, login: who?.login, day: opensOn(year) }
  const p = (s, cls = '') => `<p${cls && ` class="${cls}"`}>${esc(s)}</p>`
  const err = e ? `<p class="err" role="alert">${esc(w('e_' + e, v))}</p>` : ''
  const cardWords = Object.fromEntries(['commits', 'weeks', 'top', 'no', 'of', 'since', 'until'].map((k) => [k, w(k, { p: '{p}', n: '{n}', day: '{day}' })]).concat([['months', m('months')]]))
  const card = content ? `<div class="yb-card">${yearCard(content, { login: who.login, number: claim?.number ?? 0, words: cardWords })}</div>` : ''
  const short = (a) => a.slice(0, 10) + '…' + a.slice(-6)
  const said = Object.fromEntries(['loading', 'choosing', 'preparing', 'sign', 'free', 'signing', 'checking', 'e_address', 'e_mainnet', 'e_taken', 'e_unknown', 'e_proof', 'e_busy', 'e_wallet', 'e_origin', 'e_login'].map((k) => [k, w(k, v)]))
  // two taps: connect, then sign
  const wallet = (label, link) => `<button type="button" id="wallet" class="${link ? '' : 'quiet'}" hidden data-link="${link ? 1 : 0}" data-lib="${esc(base)}/wallet.js?v=${esc(build)}" data-words="${esc(JSON.stringify({ ...said, connect: label }))}">${esc(label)}</button><noscript>${p(w('js'), 'small')}</noscript><p id="wallet-say" class="small" role="status"></p><script type="module" src="${esc(base)}/year-badge.js?v=${esc(build)}"></script>`
  const mine = linked ? `<form class="mine" method="post" action="${esc(base)}/badges/unlink?lang=${lang}"><span>${esc(w('wallet', { a: short(linked.address) }))}</span><button type="submit" class="quiet">${esc(w('unlink'))}</button></form>` : ''
  const github = () => `<a class="btn" href="${esc(base)}/badges/start?lang=${lang}" rel="nofollow">${esc(w('start'))}</a>`
  // GitHub comes first: the script shows the wallet only in a browser where one was linked
  const enter = `${github()}${p(w('startHelp'), 'small')}<div id="again" hidden>${wallet(w('enter'), false)}${p(w('enterHelp'), 'small')}</div>`
  const join = who?.git ? `${wallet(w('link'), true)}${p(w('linkHelp'), 'small')}` : `${github()}${p(w('needgit'), 'small')}`
  const net = p(w('testnet'), 'small')
  let body
  // out of the season a wallet can still be linked, and unlinked
  if (!open) body = `${p(w('closed', v))}${err}${!who ? enter : linked ? mine : join}`
  else if (!who) body = `${err}${enter}${net}`
  else if (!content) body = `${err}${p(w(why, v))}${mine}`
  else if (claim?.number != null) body = `${card}<div class="mid">${esc(w('yours', { n: claim.number }))}</div>${claim.tx ? `<p><a href="https://testnet.explorer.nervos.org/transaction/${esc(claim.tx)}" rel="noopener">${esc(w('tx'))}</a></p>` : ''}${net}${mine}`
  else if (claim) body = `${card}${p(send ? w('way') : w('dry'))}`
  else if (!linked) body = `${card}${err}${join}`
  else body = `${card}${mine}<div class="mid">${esc(w('pubh'))}</div>${p(w('pub'))}<form method="post" action="${esc(base)}/badges/year?lang=${lang}">${err}<button type="submit">${esc(w('get'))}</button></form>${p(w('once'), 'small')}${net}`
  const title = w('title', v)
  return shell({
    lang, base, url: `${base}/badges/year`, here: '/badges/year', title: `CKB Pulse · ${title}`, desc: w('lead'), share: { url: `${base}/badges/year?lang=${lang}`, title },
    head: `${claim && claim.number == null && send ? '<meta http-equiv="refresh" content="15">' : ''}<style>${CSS}</style>`,
    body: `${crumbs(t, { base, lang, trail: [[m('nav'), '/wrapped'], [title, null]] })}
<header class="hero"><span class="eyebrow">${esc(m('nav'))}</span><h1>${esc(title)}</h1><p class="lede">${esc(w('lead'))}</p></header>
<div class="wr"><section class="slide">${body}</section></div>${who && content ? `<p><a href="${esc(base)}/wrapped/${encodeURIComponent(who.login)}?lang=${lang}">${esc(w('back'))}</a></p>` : ''}`,
  })
}
