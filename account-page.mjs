// The page of the account, /account: who is in, the wallet and what it holds, the badges, and how to leave. Only its owner
// sees it. The balance and the wallet need a script (web/account.js); the rest is plain forms.
import { shell, wr } from './wrapped.mjs'
import { words } from './cards.mjs'
import { crumbs } from './digest.mjs'
import { yearCard } from './year-badge.mjs'
import { opensOn, levelOf } from './badges.mjs'
import { lessonsCard } from './lesson-badge.mjs'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const AC = {
  en: {
    lh: 'Your lessons', lget: 'Get my {n} badges', lone: 'One lesson in Pulse came from a fix of yours.', lsome: '{n} lessons in Pulse came from fixes of yours. There is a badge at 1, 5 and 25.', lnext: 'The next badge is at {n} lessons.', lnoneh: 'No lesson from you yet', lnone: 'When Pulse learns something from a fix of yours, it becomes a public lesson and a badge for you.', lsee: 'See the lessons', lonce: 'One badge for each account and level. The numbers cannot be changed later.', c_one: 'fix that taught CKB something', c_many: 'fixes that taught CKB something', c_lessons: 'lessons so far', c_projects: 'projects', c_first: 'first fix', lmine: '{n} fixes that taught CKB something', lmine1: 'Your first fix that taught CKB something', c_kind: 'LESSONS',
    start: 'Continue with GitHub', startHelp: 'GitHub tells Pulse which account is yours. Pulse asks for no permission and cannot see or change your repositories.', get: 'Get my badge', way: 'On its way to your wallet. This page looks again by itself.', dry: 'Trial: nothing is sent.', tx: 'See the transaction',
    none: 'No commits by @{login} in the projects Pulse follows in {year}.', ai: 'This account is counted as an AI account, and these get no badge.', younger: 'This GitHub account is younger than the first commit counted for @{login}. Write to hello@lusocryptolabs.com if that is wrong.', e_login: 'GitHub did not confirm the account. Try again.', commits: 'commits to CKB projects', weeks: 'weeks active',
    top: 'Top {p}%', no: 'No. {n}', of: 'of {n}', since: 'on CKB since', until: 'until {day}', link: 'Connect my wallet',
    linkHelp: 'You prove the wallet is yours by signing a message. It is free, nothing goes on the chain, and Pulse shows the link to nobody.', unlink: 'Unlink it', pubh: 'Before you ask for it', pub: 'The badge is public and cannot be hidden later. GitHub logins are public too, so anyone can find out that this wallet is yours, and see what is in it. If you do not want that, link a wallet you keep only for this.',
    once: 'One badge for each account and year. The numbers cannot be changed later.', loading: 'One moment.', choosing: 'Choose your wallet.', preparing: 'Preparing the message.', sign: 'Sign the message', free: 'Ready. The next tap opens your wallet to sign. It is free.',
    signing: 'Go on in your wallet.', checking: 'Checking the signature.', js: 'Connecting a wallet needs JavaScript.', e_address: 'That wallet did not give an address of the CKB testnet.', e_mainnet: 'That wallet is on the mainnet. Change it to the testnet and try again.', e_taken: 'That wallet is linked to another GitHub account, or has its badge.',
    e_proof: 'The signature did not prove the wallet. Try again.', e_busy: 'The wallet could not be checked now. Try again in a minute.', e_wallet: 'The wallet did not finish. Try again.', e_origin: 'Open this page again and try.', account: 'Account',
    h1: 'Your account', lead: 'The balance of your CKB wallet and your badges, in a place only you see. The rest of Pulse needs no account.', out: 'Log out', wallet: 'CKB wallet', noWallet: 'Connect your wallet to see its balance and receive badges.', confirm: 'Confirm with GitHub',
    confirmLink: 'To connect a wallet, Pulse confirms first that it is still you.', reading: 'Reading the balance', freeOnly: 'Test CKB, with no value. What is in tokens or in the Nervos DAO is not counted.', zero: 'Receiving badges uses no CKB.', down: 'The testnet did not answer. The balance cannot be read now.', retry: 'Try again',
    balanceJs: 'The balance needs JavaScript.', notYet: 'Not yours yet', opens: 'Opens on {day}', soFar: 'This is your {year} so far. The numbers change until the last week is counted.', until31: 'You can ask for it until {day}.', year: 'Your {year} on CKB',
    onWay: 'On its way', yours: 'It is yours, number {n}', testnet: 'On the CKB testnet for now: it can be reset.', first: 'Connect your wallet first', goes: 'That is where the badge goes.',
    noBadge: 'You have no badges yet', had: 'This account already had the {year} badge, and deleted its data here. The badge is still in the wallet.', hadh: 'There is one badge for each year', all: 'Log out on every device', allHelp: 'Ends the session in every browser where you entered, this one too.', allGo: 'Log out everywhere',
    del: 'Delete my data', delHelp: 'Pulse forgets your wallet, your badges and your sessions. The badges you have stay in your wallet, and are public on the chain. Pulse keeps only a code that stops a second badge of the same kind. The public activity Pulse shows from GitHub does not change.', delGo: 'Delete my data', delConfirm: 'Before deleting, Pulse confirms with GitHub that it is you.', e_ended: 'Your session ended. Enter again.', e_deleted: 'Your data was deleted.',
    e_again: 'Ten minutes have passed. Open this page again and confirm with GitHub.',
  },
  pt: {
    lh: 'As tuas lições', lget: 'Receber os meus {n} badges', lone: 'Uma lição do Pulse veio de uma correção tua.', lsome: '{n} lições do Pulse vieram de correções tuas. Há um badge à 1.ª, à 5.ª e à 25.ª.', lnext: 'O próximo badge é às {n} lições.', lnoneh: 'Ainda não há lições tuas', lnone: 'Quando o Pulse aprende alguma coisa com uma correção tua, ela passa a ser uma lição pública e um badge para ti.', lsee: 'Ver as lições', lonce: 'Um badge por conta e por nível. Os números não se mudam depois.', c_one: 'correção que ensinou algo à CKB', c_many: 'correções que ensinaram algo à CKB', c_lessons: 'lições até agora', c_projects: 'projetos', c_first: 'primeira correção', lmine: '{n} correções que ensinaram algo à CKB', lmine1: 'A tua primeira correção que ensinou algo à CKB', c_kind: 'LIÇÕES',
    start: 'Continuar com o GitHub', startHelp: 'O GitHub diz ao Pulse qual é a tua conta. O Pulse não pede permissões e não vê nem muda os teus repositórios.', get: 'Receber o meu badge', way: 'A caminho da tua carteira. Esta página volta a ver sozinha.', dry: 'Ensaio: nada é enviado.', tx: 'Ver a transação',
    none: 'Não há commits de @{login} nos projetos que o Pulse segue em {year}.', ai: 'Esta conta conta como conta de IA, e essas não recebem badge.', younger: 'Esta conta do GitHub é mais nova do que o primeiro commit contado para @{login}. Se estiver errado, escreve para hello@lusocryptolabs.com.', e_login: 'O GitHub não confirmou a conta. Tenta outra vez.', commits: 'commits em projetos CKB', weeks: 'semanas ativas',
    top: 'Top {p}%', no: 'N.º {n}', of: 'de {n}', since: 'na CKB desde', until: 'até {day}', link: 'Ligar a minha carteira',
    linkHelp: 'Provas que a carteira é tua ao assinar uma mensagem. É grátis, nada vai para a chain, e o Pulse não mostra a ligação a ninguém.', unlink: 'Desligar', pubh: 'Antes de o pedires', pub: 'O badge é público e não se pode esconder depois. Os logins do GitHub também são públicos, por isso qualquer pessoa pode descobrir que esta carteira é tua e ver o que lá está. Se não queres isso, liga uma carteira que uses só para isto.',
    once: 'Um badge por conta e por ano. Os números não se mudam depois.', loading: 'Um momento.', choosing: 'Escolhe a tua carteira.', preparing: 'A preparar a mensagem.', sign: 'Assinar a mensagem', free: 'Pronto. O próximo toque abre a tua carteira para assinares. É grátis.',
    signing: 'Continua na tua carteira.', checking: 'A confirmar a assinatura.', js: 'Para ligar uma carteira é preciso JavaScript.', e_address: 'Essa carteira não deu um endereço da testnet da CKB.', e_mainnet: 'Essa carteira está na mainnet. Muda-a para a testnet e tenta outra vez.', e_taken: 'Essa carteira está ligada a outra conta do GitHub, ou já tem o badge dela.',
    e_proof: 'A assinatura não provou a carteira. Tenta outra vez.', e_busy: 'Não foi possível confirmar a carteira agora. Tenta daqui a um minuto.', e_wallet: 'A carteira não acabou. Tenta outra vez.', e_origin: 'Abre esta página de novo e tenta.', account: 'Conta',
    h1: 'A tua conta', lead: 'O saldo da tua carteira CKB e os teus badges, num sítio que só tu vês. O resto do Pulse não precisa de conta.', out: 'Sair', wallet: 'Carteira CKB', noWallet: 'Liga a tua carteira para veres o saldo e receberes badges.', confirm: 'Confirmar com o GitHub',
    confirmLink: 'Para ligar uma carteira, o Pulse confirma primeiro que ainda és tu.', reading: 'A ler o saldo', freeOnly: 'CKB de teste, sem valor. O que está em tokens ou no Nervos DAO não entra.', zero: 'Receber badges não gasta CKB.', down: 'A testnet não respondeu. O saldo não se pode ler agora.', retry: 'Tentar outra vez',
    balanceJs: 'Para ver o saldo é preciso JavaScript.', notYet: 'Ainda não é teu', opens: 'Abre a {day}', soFar: 'Este é o teu {year} até agora. Os números mudam até a última semana estar contada.', until31: 'Podes pedi-lo até {day}.', year: 'O teu {year} na CKB',
    onWay: 'A caminho', yours: 'É teu, o número {n}', testnet: 'Por agora na testnet da CKB: pode ser apagada.', first: 'Liga primeiro a tua carteira', goes: 'É para lá que o badge vai.',
    noBadge: 'Ainda não tens badges', had: 'Esta conta já teve o badge de {year} e apagou aqui os seus dados. O badge continua na carteira.', hadh: 'Há um badge por ano', all: 'Sair em todos os aparelhos', allHelp: 'Termina a sessão em todos os browsers onde entraste, este incluído.', allGo: 'Sair em todos',
    del: 'Apagar os meus dados', delHelp: 'O Pulse esquece a tua carteira, os teus badges e as tuas sessões. Os badges que tens ficam na tua carteira e são públicos na chain. O Pulse guarda só um código que impede um segundo badge igual. A atividade pública do GitHub que o Pulse mostra não muda.', delGo: 'Apagar os meus dados', delConfirm: 'Antes de apagar, o Pulse confirma com o GitHub que és tu.', e_ended: 'A sessão terminou. Entra outra vez.', e_deleted: 'Os teus dados foram apagados.',
    e_again: 'Passaram dez minutos. Abre esta página de novo e confirma com o GitHub.',
  },
  zh: {
    lh: '你的经验', lget: '领取我的 {n} 枚徽章', lone: '你的一次修复成为了 Pulse 中的一条经验。', lsome: '你有 {n} 次修复成为了 Pulse 中的经验。达到 1、5、25 条时各有一枚徽章。', lnext: '下一枚徽章在 {n} 条经验时获得。', lnoneh: '还没有来自你的经验', lnone: '当 Pulse 从你的修复中学到东西时，它会成为一条公开的经验，也会成为你的一枚徽章。', lsee: '查看经验', lonce: '每个账户每个等级一枚。数字之后不能更改。', c_one: '次让 CKB 学到东西的修复', c_many: '次让 CKB 学到东西的修复', c_lessons: '条经验', c_projects: '个项目', c_first: '首次修复', lmine: '{n} 次让 CKB 学到东西的修复', lmine1: '你第一次让 CKB 学到东西的修复', c_kind: '经验',
    start: '使用 GitHub 继续', startHelp: 'GitHub 会告诉 Pulse 哪个账户是你的。Pulse 不请求任何权限，看不到也改不了你的仓库。', get: '领取我的徽章', way: '正在送往你的钱包。本页会自动刷新。', dry: '试运行：不会发送任何内容。', tx: '查看交易',
    none: '{year} 年在 Pulse 关注的项目中没有 @{login} 的提交。', ai: '此账户被计为 AI 账户，这类账户没有徽章。', younger: '此 GitHub 账户的创建时间晚于 @{login} 的首次提交。如有错误，请写信至 hello@lusocryptolabs.com。', e_login: 'GitHub 未能确认账户。请重试。', commits: '次提交到 CKB 项目', weeks: '活跃周数',
    top: '前 {p}%', no: '第 {n} 名', of: '共 {n} 人', since: '开始参与 CKB', until: '截至 {day}', link: '连接我的钱包',
    linkHelp: '通过签署一条消息证明钱包是你的。免费，不会上链，Pulse 也不会向任何人显示这一关联。', unlink: '取消关联', pubh: '领取之前', pub: '徽章是公开的，之后无法隐藏。GitHub 用户名也是公开的，因此任何人都可以查出这个钱包是你的，并看到其中的资产。如果你不希望这样，请关联一个专门用于此的钱包。',
    once: '每个账户每年一枚。数字之后不能更改。', loading: '请稍候。', choosing: '选择你的钱包。', preparing: '正在准备消息。', sign: '签署消息', free: '已就绪。再点一次将打开钱包进行签名。免费。',
    signing: '请在钱包中继续。', checking: '正在验证签名。', js: '连接钱包需要 JavaScript。', e_address: '该钱包没有给出 CKB 测试网地址。', e_mainnet: '该钱包处于主网。请切换到测试网后重试。', e_taken: '该钱包已关联另一个 GitHub 账户，或已有徽章。',
    e_proof: '签名未能证明钱包归属。请重试。', e_busy: '现在无法验证钱包。请一分钟后重试。', e_wallet: '钱包未完成操作。请重试。', e_origin: '请重新打开本页再试。', account: '账户',
    h1: '你的账户', lead: '你的 CKB 钱包余额和徽章，只有你能看到。Pulse 的其他内容无需账户。', out: '退出登录', wallet: 'CKB 钱包', noWallet: '连接钱包，即可查看余额并领取徽章。', confirm: '通过 GitHub 确认',
    confirmLink: '连接钱包之前，Pulse 会先确认仍是你本人。', reading: '正在读取余额', freeOnly: '测试用 CKB，没有价值。不包括代币或 Nervos DAO 中的部分。', zero: '领取徽章不消耗 CKB。', down: '测试网没有响应，暂时无法读取余额。', retry: '重试',
    balanceJs: '查看余额需要 JavaScript。', notYet: '还不是你的', opens: '{day} 开放', soFar: '这是你到目前为止的 {year} 年。在最后一周统计完之前，数字还会变化。', until31: '可在 {day} 之前领取。', year: '你在 CKB 的 {year} 年',
    onWay: '正在送达', yours: '它是你的，编号 {n}', testnet: '目前在 CKB 测试网上：测试网可能会被重置。', first: '请先连接钱包', goes: '徽章会送到那里。',
    noBadge: '你还没有徽章', had: '此账户已领取过 {year} 年的徽章，并在这里删除了数据。徽章仍在钱包中。', hadh: '每年一枚徽章', all: '在所有设备上退出', allHelp: '结束你登录过的所有浏览器中的会话，包括这一个。', allGo: '全部退出',
    del: '删除我的数据', delHelp: 'Pulse 会忘记你的钱包、徽章和会话。你已有的徽章仍在你的钱包中，并在链上公开。Pulse 只保留一个代码，用来防止重复领取同一枚徽章。Pulse 展示的 GitHub 公开活动不会改变。', delGo: '删除我的数据', delConfirm: '删除之前，Pulse 会通过 GitHub 确认是你本人。', e_ended: '会话已结束。请重新登录。', e_deleted: '你的数据已删除。',
    e_again: '已超过十分钟。请重新打开本页，并通过 GitHub 确认。',
  },
}
export const ac = (lang) => { const w = { ...AC.en, ...(AC[lang] || {}) }; return (k, v) => String(w[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v?.[x] ?? '') }

const CSS = `.acct .who{display:flex;align-items:center;gap:14px;margin-top:4px}.acct .who img{flex:none;width:52px;height:52px}.acct .who h1{flex:1;min-width:0;margin:0;overflow-wrap:anywhere;font-size:clamp(23px,4vw,40px);line-height:1.15}
.acct form,.slide form{margin:0}
.slide a.btn,.slide button,.acct button{align-self:start;display:inline-flex;align-items:center;min-height:44px;padding:0 22px;border:0;background:var(--fg);color:var(--ink);font:700 15px var(--font-ui,system-ui,sans-serif);text-decoration:none;cursor:pointer}
.slide button.quiet,.acct button{background:none;color:var(--fg);border:1px solid var(--edge)}.slide [hidden]{display:none}.slide button:disabled{opacity:.6}
.slide form.mine{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.slide form.mine a{color:var(--fg);font:14px var(--font-num,monospace);padding:12px 0;overflow-wrap:anywhere}
.khead{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%}.net{font:700 11px var(--font-num,monospace);letter-spacing:.12em;border:1px solid var(--mut);padding:5px 8px}
.slide .wait{color:var(--mut)}
.slide p.small{font-size:14px}.slide p.err,.wr>p.err{color:var(--fg);border-left:3px solid var(--signal);padding-left:12px;margin:0;font-size:16px}
.slide.badge{padding:0;display:grid;gap:0;grid-template-columns:minmax(0,1fr);justify-content:stretch;scroll-margin-top:20px}.yb-card svg{display:block;width:100%;height:auto}.slide.badge>div:last-child{padding:22px;display:grid;gap:10px;align-content:center;justify-items:start}.slide.badge a:not(.btn){display:inline-block;padding:12px 0}
.slide.badge.draft{border-style:dashed;border-color:var(--mut)}.slide.badge.draft .yb-card{opacity:.62}
.slide.data{padding:0;gap:0}.data details+details{border-top:1px solid var(--edge)}.data summary{min-height:52px;box-sizing:border-box;padding:16px 22px;font-weight:700;cursor:pointer}.data details>div{padding:0 22px 22px;display:grid;gap:12px;justify-items:start}
@media (max-width:639px){.acct .who{gap:10px}.acct .who img{width:44px;height:44px}.acct .who h1{font-size:clamp(16px,calc((100vw - 200px) / var(--n) * 1.62),23px)}.acct .who button{padding:0 14px}}
@media (min-width:640px){.slide.badge{grid-template-columns:minmax(0,440px) minmax(0,1fr)}}`

/** `s` the session, `recent` whether GitHub confirmed it in the last minutes, `given` the badges of this person. */
export function accountPage({ lang, base, year, open, send, build = '', s = null, recent = false, until = 0, linked = null, given = [], taught = null, claim = null, content = null, why = '', e = '', opened = false }) {
  const w = ac(lang), t = words(lang), m = wr(lang), b = esc(base)
  const day = (iso) => new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso))
  const v = { year, login: s?.login }
  const p = (x, cls = '') => `<p${cls && ` class="${cls}"`}>${esc(x)}</p>`, k = (x) => `<span class="k">${esc(x)}</span>`, mid = (x) => `<div class="mid">${esc(x)}</div>`
  const slide = (x, cls = '', id = '') => `<section class="slide${cls && ' ' + cls}"${id && ` id="${id}"`}>${x}</section>`
  const form = (act, label, cls = 'quiet') => `<form method="post" action="${b}/account/${act}?lang=${lang}"><button type="submit"${cls && ` class="${cls}"`}>${esc(label)}</button></form>`
  const github = (label, to = '') => `<a class="btn" href="${b}/badges/start?lang=${lang}${to && `&amp;to=${to}`}" rel="nofollow">${esc(label)}</a>`
  const err = e ? `<p class="err" role="alert">${esc(w('e_' + e, v))}</p>` : ''
  // two taps: connect, then sign
  const said = Object.fromEntries(['loading', 'choosing', 'preparing', 'sign', 'free', 'signing', 'checking', 'e_address', 'e_mainnet', 'e_taken', 'e_proof', 'e_busy', 'e_wallet', 'e_origin', 'e_login', 'e_again'].map((x) => [x, w(x, v)]))
  const wallet = (label) => `<button type="button" id="wallet" hidden data-lib="${b}/wallet.js?v=${esc(build)}" data-words="${esc(JSON.stringify({ ...said, connect: label }))}">${esc(label)}</button><noscript>${p(w('js'), 'small')}</noscript><p id="wallet-say" class="small" role="status"></p>`
  const script = `<script type="module" src="${b}/account.js?v=${esc(build)}"></script>`
  const cardWords = { ...Object.fromEntries(['commits', 'weeks', 'top', 'no', 'of', 'since', 'until'].map((x) => [x, w(x, { p: '{p}', n: '{n}', day: '{day}' })])), months: m('months') }
  const taughtWords = { ...Object.fromEntries(['kind', 'one', 'many', 'lessons', 'projects', 'first'].map((x) => [x, w('c_' + x)])), until: w('until', { day: '{day}' }), months: m('months') }
  const badge = (c, number, text, cls = '', id = '', key = null) => slide(`<div class="yb-card">${key ? lessonsCard(c, { login: s.login, number, words: taughtWords }) : yearCard(c, { login: s.login, number, words: cardWords })}</div><div>${text}</div>`, `badge${cls && ' ' + cls}`, id)

  function walletCard() {
    const head = (net) => `<div class="khead">${k(w('wallet'))}${net ? '<span class="net">TESTNET</span>' : ''}</div>`
    if (!linked) return slide(head() + p(w('noWallet')) + (recent ? wallet(w('link')) + p(w('linkHelp'), 'small') : github(w('confirm'), 'link') + p(w('confirmLink'), 'small')), '', 'wallet-card')
    const a = linked.address
    return slide(`${head(true)}<div id="balance" data-from="${b}/account/balance" data-lang="${lang === 'zh' ? 'zh-CN' : lang}"><div class="mid wait" role="status">${esc(w('reading'))}</div></div><noscript>${p(w('balanceJs'), 'small')}</noscript>
<p id="balance-down" class="err" role="alert" hidden>${esc(w('down'))}</p><button type="button" id="balance-again" class="quiet" hidden>${esc(w('retry'))}</button>
<p id="balance-note" class="small" data-zero="${esc(w('zero'))}">${esc(w('freeOnly'))}</p>
<form class="mine" method="post" action="${b}/account/unlink?lang=${lang}"><a href="https://testnet.explorer.nervos.org/address/${esc(a)}" rel="noopener noreferrer" target="_blank">${esc(a.slice(0, 10) + '…' + a.slice(-6))}</a><button type="submit" class="quiet">${esc(w('unlink'))}</button></form>`, '', 'wallet-card')
  }
  function season() { // the badge of the year this page is about, unless it was given
    if (given.some((c) => c.year === year)) return ''
    if (claim) return badge(claim.content, 0, k(w('year', v)) + (send ? mid(w('onWay')) + p(w('way')) : mid(w('dry'))), '', 'badge')
    if (why === 'had') return slide(mid(w('hadh')) + p(w('had', v)), '', 'badge')
    if (!content) return slide((given.length || taught?.lessons ? '' : mid(w('noBadge'))) + p(w(why || 'none', v)), '', 'badge')
    if (!open) return badge(content, 0, k(w('notYet')) + mid(w('opens', { day: day(opensOn(year)) })) + p(w('soFar', v)) + p(w('until31', { day: day(`${year + 1}-01-31`) }), 'small'), 'draft', 'badge')
    const last = k(w('until31', { day: day(`${year + 1}-01-31`) }).replace(/[.。]$/, ''))
    if (!linked) return badge(content, 0, last + mid(w('first')) + p(w('goes')), 'draft', 'badge')
    return badge(content, 0, last + mid(w('pubh')) + p(w('pub'), 'small') + form('badge', w('get'), '') + p(w('once'), 'small'), '', 'badge')
  }
  const mine = (c) => badge(c.content, c.number, k(levelOf(c.year) === 1 ? w('lmine1') : levelOf(c.year) ? w('lmine', { n: levelOf(c.year) }) : w('year', { year: c.year })) + mid(w('yours', { n: c.number })) + p(w('testnet'), 'small') + (c.tx ? `<p><a href="https://testnet.explorer.nervos.org/transaction/${esc(c.tx)}" rel="noopener noreferrer" target="_blank">${esc(w('tx'))}</a></p>` : ''), '', '', levelOf(c.year))
  /** The badges of lessons: one card, of the highest level that can be asked for or is on its way, for all of them. */
  function lessons() {
    if (!taught) return ''
    const { lessons: n, next, waiting, can } = taught, at = `<p><a href="${b}/learned?lang=${lang}">${esc(w('lsee'))}</a></p>`, more = next ? p(w('lnext', { n: next }), 'small') : ''
    const top = (list) => list.at(-1), card = (c, text, cls = '') => badge(c, 0, text, cls, 'lessons', true)
    if (waiting.length) return card(top(waiting).content, k(w('lh')) + (send ? mid(w('onWay')) + p(w('way')) : mid(w('dry'))))
    if (!n) return slide(k(w('lh')) + mid(w('lnoneh')) + p(w('lnone')) + at, '', 'lessons')
    const said = k(w('lh')) + p(n === 1 ? w('lone') : w('lsome', { n }))
    if (!can.length) return slide(said + more + at, '', 'lessons')
    if (!linked) return card(top(can).content, said + mid(w('first')) + p(w('goes')), 'draft')
    return card(top(can).content, said + p(w('pub'), 'small') + form('lessons', can.length > 1 ? w('lget', { n: can.length }) : w('get'), '') + p(w('lonce'), 'small'))
  }
  const data = () => slide(`<details><summary>${esc(w('all'))}</summary><div>${p(w('allHelp'), 'small')}${form('out-all', w('allGo'))}</div></details><details${opened ? ' open' : ''}><summary>${esc(w('del'))}</summary><div>${p(w('delHelp'), 'small')}${recent ? form('delete', w('delGo')) : p(w('delConfirm'), 'small') + github(w('confirm'), 'delete')}</div></details>`, 'data', 'data')

  const head = `${crumbs(t, { base, lang, trail: [[w('account'), null]] })}`
  const body = s
    ? `<header class="hero acct" id="acct" data-id="${esc(s.uid)}" data-until="${until}" data-linked="${linked ? 1 : 0}">${head}<span class="eyebrow">${esc(w('account'))}</span><div class="who"><img src="https://avatars.githubusercontent.com/u/${encodeURIComponent(s.uid)}?s=104" alt="" width="52" height="52"><h1 style="--n:${s.login.length + 1}">@${esc(s.login)}</h1>${form('out', w('out'), '')}</div></header>
<div class="wr">${err}${walletCard()}${season()}${lessons()}${given.map(mine).join('')}${data()}</div>`
    // GitHub comes first, and the wallet only after it
    : `<header class="hero" id="acct">${head}<span class="eyebrow">${esc(w('account'))}</span><h1>${esc(w('h1'))}</h1><p class="lede">${esc(w('lead'))}</p></header>
<div class="wr">${slide(`${err}${github(w('start'))}${p(w('startHelp'), 'small')}`)}</div>`
  return shell({
    lang, base, url: `${base}/account`, here: '/account', current: 'account', title: `CKB Pulse · ${w('account')}`, desc: w('lead'), share: null,
    head: `${((claim && claim.number == null) || taught?.waiting.length) && send ? '<meta http-equiv="refresh" content="15">' : ''}<style>${CSS}</style>`, body: body + script,
  })
}
