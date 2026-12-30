// The wallet button of the account page, in the browser: choose a wallet, then sign the proof the server asks for. Built
// into public/wallet.js by scripts/build-wallet.mjs, and loaded only when the button is pressed.
import { ccc } from '@ckb-ccc/connector'
import { CellulaWalletSigner } from 'cellula-sdk'
import CELLULA from './cellula.svg'

const KEPT = 'ckbpulse.wallet', PLACE = { wallet: 'https://app.testnet.cellula.id', sealed: 'https://testnet.cellula.id/api/r' }
/** The Cellula Wallet, which CCC does not list yet. The server judges its address, and prepares what it signs. */
class Cellula extends CellulaWalletSigner {
  constructor(client) { super(client, PLACE) }
  get addresses() { try { const v = JSON.parse(localStorage.getItem(KEPT)); return Array.isArray(v) && v.length ? v : null } catch { return null } }
  async connect() {
    const r = await this.ask({ kind: 'connect' })
    if (r.kind !== 'linked' || !r.addresses?.length) throw new Error('the wallet did not connect')
    localStorage.setItem(KEPT, JSON.stringify(r.addresses))
  }
  async disconnect() { try { localStorage.removeItem(KEPT) } catch {} }
}
class Wallets extends ccc.SignersController {
  async addRealSigners(c) {
    try { await this.addSigners('Cellula', CELLULA, [{ name: 'CKB', signer: new Cellula(c.client) }], c) } catch {} // one wallet never keeps the others out
    await super.addRealSigners(c)
  }
  // The connector says it closed before it says who connected, so the wallet itself is followed.
  async addSigner(wallet, icon, info, c) {
    const { signer } = info, connect = signer.connect.bind(signer)
    signer.connect = async () => { await connect(); if (await signer.isConnected()) end(signer) }
    return super.addSigner(wallet, icon, info, c)
  }
}

let box = null, waiting = null
const end = (v) => { if (box) { box.style.display = 'none'; box.requestUpdate?.() } const w = waiting; waiting = null; w?.(v) }
/** Opens the list of wallets; the signer the person chose, or null when they closed it. */
export function choose() {
  if (!box) {
    const client = new ccc.ClientPublicTestnet()
    box = document.createElement('ccc-connector')
    Object.assign(box, { client, clientOptions: [{ name: 'CKB Testnet', client }], signersController: new Wallets(), name: 'CKB Pulse', icon: new URL('/icon-192.png', location.href).href, hideKhie: true })
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;display:none;--background:#fff;--divider:#eee;--btn-primary:#f8f8f8;--btn-primary-hover:#efeeee;--btn-secondary:#ddd;--btn-secondary-hover:#ccc;--btn-color:currentColor;--icon-primary:#1e1e1e;--icon-secondary:#666;color:#1e1e1e;--tip-color:#666'
    box.addEventListener('connection', (e) => e.stopPropagation())
    box.addEventListener('close', () => end(null))
    document.body.append(box)
  }
  try { box.disconnect() } catch {}
  box.backToHome?.(); box.style.display = ''; box.requestUpdate?.()
  return new Promise((ok) => { waiting = ok })
}
/** The transaction of the proof as this wallet signs it. */
export const prepare = async (signer, asked) => { const tx = ccc.Transaction.from(asked.tx); return asked.ready ? tx : signer.prepareTransaction(tx) }
export const sign = async (signer, tx) => JSON.parse((await signer.signOnlyTransaction(tx)).stringify())
