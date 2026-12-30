// The page's own script: the note for the menu, the balance, and the wallet: connect, then sign in a tap of its own (a
// browser blocks a window that opens long after a tap).
const $ = (id) => document.getElementById(id), me = $('acct').dataset
const kept = { set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} }, get: (k) => { try { return localStorage.getItem(k) } catch { return null } } }

// what this browser remembers follows what the server says: out, there is no note and no wallet address; in without a
// wallet, not that one was linked either
kept.set('ckbpulse.account', me.id ? JSON.stringify({ id: Number(me.id), until: Number(me.until) }) : null)
if (me.linked !== '1') for (const k of ['ckbpulse.wallet', 'ccc-connection-info']) kept.set(k, null)
if (me.id) kept.set('ckbpulse.linked', me.linked === '1' ? '1' : null)
document.dispatchEvent(new Event('pm:account'))

// the CKB of the wallet, whole and rounded down: nobody is told they have more than they do
const box = $('balance')
async function balance() {
  const said = box.firstElementChild, down = $('balance-down'), again = $('balance-again'), note = $('balance-note')
  box.hidden = note.hidden = false; down.hidden = again.hidden = true
  try {
    const r = await fetch(box.dataset.from, { headers: { accept: 'application/json' }, cache: 'no-store' })
    if (r.status === 401) { location.reload(); return }
    if (!r.ok) throw new Error(r.status)
    const free = BigInt((await r.json()).free), ckb = free / 100000000n
    said.textContent = `${ckb === 0n && free > 0n ? '< 1' : ckb.toLocaleString(box.dataset.lang, { useGrouping: 'always' })} CKB`; said.classList.remove('wait')
    if (free === 0n) note.textContent = note.dataset.zero
  } catch { box.hidden = note.hidden = true; down.hidden = again.hidden = false }
}
if (box) { $('balance-again').addEventListener('click', balance); balance() }

const go = $('wallet')
if (go) {
  const say = $('wallet-say'), W = JSON.parse(go.dataset.words), joins = go.dataset.link === '1'
  let lib = null, signer = null, tx = null, nonce = '', at = 0
  const post = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || r.status), { said: W['e_' + j.error] }); return j }
  const show = (text, err) => { say.textContent = text; say.className = err ? 'err' : 'small' }
  go.hidden = false
  // a wallet enters by itself only after GitHub: this browser remembers that one was linked
  if (!joins && kept.get('ckbpulse.linked')) $('again').hidden = false
  go.addEventListener('click', async () => {
    go.disabled = true
    try {
      if (tx && Date.now() - at < 8 * 60e3) {
        show(W.signing)
        const signed = await lib.sign(signer, tx)
        show(W.checking)
        const r = await post('/badges/prove', { nonce, tx: signed })
        kept.set('ckbpulse.linked', '1'); location.assign(r.to); return
      }
      show(W.loading)
      lib ??= await import(go.dataset.lib)
      show(W.choosing)
      signer = await lib.choose()
      if (!signer) { show(''); return }
      show(W.preparing)
      const asked = await post('/badges/ask', { address: await signer.getRecommendedAddress(), link: joins })
      tx = await lib.prepare(signer, asked); nonce = asked.nonce; at = Date.now()
      go.textContent = W.sign; show(W.free)
    } catch (e) { if (e.said) { tx = null; go.textContent = W.connect } show(e.said || W.e_wallet, true) } finally { go.disabled = false }
  })
}
