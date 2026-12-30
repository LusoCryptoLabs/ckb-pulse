// The page's own script: connect, then sign in a tap of its own (a browser blocks a window that opens long after a tap).
const go = document.getElementById('wallet'), say = document.getElementById('wallet-say'), W = JSON.parse(go.dataset.words)
let lib = null, signer = null, tx = null, nonce = '', at = 0
const post = async (path, body) => { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || r.status), { said: W['e_' + j.error] }); return j }
const show = (text, err) => { say.textContent = text; say.className = err ? 'err' : 'small' }
go.hidden = false
// a wallet enters by itself only after GitHub: this browser remembers that one was linked
const mark = (v) => { try { if (v === undefined) return localStorage.getItem('ckbpulse.linked'); v ? localStorage.setItem('ckbpulse.linked', '1') : localStorage.removeItem('ckbpulse.linked') } catch {} }
const joins = go.dataset.link === '1'
if (joins) mark(false); else if (mark()) document.getElementById('again').hidden = false
go.addEventListener('click', async () => {
  go.disabled = true
  try {
    if (tx && Date.now() - at < 8 * 60e3) {
      show(W.signing)
      const signed = await lib.sign(signer, tx)
      show(W.checking)
      const r = await post('/badges/prove', { nonce, tx: signed })
      mark(true); location.assign(r.to); return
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
