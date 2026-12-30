// A wallet proves that it controls an address by signing a transaction that can never be committed (ckb-ward), and its
// own lock script judges the signature, run in a CKB-VM here. Any wallet that signs a transaction can do it, for free.
// The VM runs in a thread of its own, opened for a proof and closed when idle: the pages do not wait for it, and its
// memory is given back.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

export const TESTNET = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606' // the genesis hash
export const PROOF_AGE = 600 // seconds from asking to signing
const RPC = 'https://testnet.ckb.dev/rpc'

if (!isMainThread && workerData?.proofs) {
  const ready = (async () => {
    const [{ ccc }, ward, vm] = await Promise.all([import('@ckb-ccc/core'), import('ckb-ward/browser'), import('ckb-vm-js')])
    const verifier = await vm.createVerifier({ wasm: fs.readFileSync(createRequire(import.meta.url).resolve('ckb-vm-js/wasm')) })
    return { ccc, ward, runLock: ward.ckbVmJs({ verifier, rpcUrl: workerData.rpc }) }
  })()
  ready.catch(() => {})
  parentPort.on('message', async (m) => {
    try {
      const { ccc, ward, runLock } = await ready
      // the main thread has taken the nonce already
      const r = await ward.verify({ lock: ccc.Script.from(m.lock), message: m.expect.message, tx: m.tx }, { rpcUrl: workerData.rpc, runLock, expect: m.expect, claimNonce: () => true })
      parentPort.postMessage({ id: m.id, ok: r.ok === true, reason: r.ok ? '' : String(r.reason || '') })
    } catch (e) { parentPort.postMessage({ id: m.id, err: String(e?.message || e) }) }
  })
}

/** `verify({ lock, tx, expect })` answers { ok, reason }. `most` proofs at once, the rest are told to come back. */
export function proofs({ rpc = RPC, limit = 45e3, idle = 60e3, most = 6 } = {}) {
  let live = null, n = 0, now = 0
  const end = (w, err) => { if (live === w) live = null; clearTimeout(w.idle); for (const x of w.jobs.values()) { clearTimeout(x.t); now--; x.no(err) } w.jobs.clear(); w.thread.terminate() }
  const open = () => {
    if (live) { clearTimeout(live.idle); return live }
    const w = live = { thread: new Worker(new URL(import.meta.url), { workerData: { proofs: true, rpc }, resourceLimits: { maxOldGenerationSizeMb: 128 } }), jobs: new Map() }
    w.thread.unref()
    w.thread.on('error', (e) => end(w, e)); w.thread.on('exit', () => end(w, new Error('the proof thread closed')))
    w.thread.on('message', (m) => {
      const x = w.jobs.get(m.id); if (!x) return
      clearTimeout(x.t); w.jobs.delete(m.id); now--
      m.err === undefined ? x.ok({ ok: m.ok, reason: m.reason }) : x.no(new Error(m.err))
      if (!w.jobs.size && live !== w) return end(w)
      if (!w.jobs.size) { w.idle = setTimeout(() => end(w), idle); w.idle.unref() }
    })
    return w
  }
  // one that takes too long is given up alone: the others go on, and what comes next gets a new thread
  const late = (w, id) => { const x = w.jobs.get(id); w.jobs.delete(id); now--; if (live === w) live = null; x.no(new Error('the proof took too long')); if (!w.jobs.size) end(w) }
  return {
    busy: () => now >= most,
    verify: (job) => new Promise((ok, no) => { const w = open(), id = ++n; now++; w.jobs.set(id, { ok, no, t: setTimeout(() => late(w, id), limit) }); w.thread.postMessage({ id, ...job }) }),
  }
}

/** What a site asks a wallet to sign. Some locks need room in the witness and cells that their wallet does not add by
 *  itself: DATA_DIR/wallet-locks.json names them, and for those the transaction goes out ready to sign.
 *  [{ codeHash, hashType, forms: [{ length, first?, witness, settings? }], deps: [{ type } | { outPoint }] }]
 *  `settings`: the cell under the lock whose type hash is the args of the lock. */
export async function template({ ccc, client, dir, lock, message }) {
  const { proofTemplate } = await import('ckb-ward/wallet')
  const tx = proofTemplate(lock, message), file = path.join(dir, 'wallet-locks.json')
  const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [], args = ccc.bytesFrom(lock.args)
  const k = known.find((x) => x.codeHash === lock.codeHash && x.hashType === lock.hashType), form = k?.forms.find((f) => f.length === args.length && (f.first === undefined || f.first === args[0]))
  if (!form) return { tx, ready: false }
  await tx.prepareSighashAllWitness(lock, form.witness, client)
  const points = []
  for (const d of k.deps) points.push(d.outPoint ? ccc.OutPoint.from(d.outPoint) : (await client.findSingletonCellByType(d.type))?.outPoint)
  if (form.settings) for await (const c of client.findCellsOnChain({ script: lock, scriptType: 'lock', scriptSearchMode: 'exact', withData: true }, 'asc', 50)) if (c.cellOutput.type?.hash() === lock.args) { points.push(c.outPoint); break }
  if (points.length !== k.deps.length + (form.settings ? 1 : 0) || points.some((p) => !p)) throw new Error('a cell of the lock was not found')
  for (const outPoint of points) tx.cellDeps.push(ccc.CellDep.from({ outPoint, depType: 'code' }))
  return { tx, ready: true }
}
