// A real signature against the lock of the testnet, run in the CKB-VM of wallet-proof.mjs. Reads the testnet, sends nothing.
//   node --test test-node/wallet-proof.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import os from 'node:os'
import { ccc } from '@ckb-ccc/core'
import { message } from 'ckb-ward/wallet'
import { proofs, template, TESTNET, PROOF_AGE } from '../wallet-proof.mjs'

const client = new ccc.ClientPublicTestnet({ url: 'https://testnet.ckb.dev/' }), judge = proofs(), key = () => new ccc.SignerCkbPrivateKey(client, '0x' + crypto.randomBytes(32).toString('hex'))
async function asked(signer, issuedAt = new Date()) {
  const a = await signer.getRecommendedAddressObj(), account = a.toString(), nonce = crypto.randomBytes(16).toString('hex')
  const words = message({ domain: 'pulse.example', account, lock: a.script, chain: TESTNET, issuedAt, nonce }), { tx } = await template({ ccc, client, dir: os.tmpdir(), lock: a.script, message: words })
  return { tx, lock: { codeHash: a.script.codeHash, hashType: a.script.hashType, args: a.script.args }, expect: { message: words, domain: 'pulse.example', account, nonce, chain: TESTNET, maxAgeSeconds: PROOF_AGE } }
}
const signed = async (signer, tx) => JSON.parse((await signer.signOnlyTransaction(await signer.prepareTransaction(tx))).stringify())

test('the key of the wallet proves it', async () => {
  const s = key(), q = await asked(s); assert.deepEqual(await judge.verify({ ...q, tx: await signed(s, q.tx) }), { ok: true, reason: '' })
})
test('no signature, a changed one, the proof of another message and an old one are refused', async () => {
  const s = key(), q = await asked(s), other = await asked(s), tx = await signed(s, q.tx), said = []
  const no = async (job) => { const r = await judge.verify(job); assert.equal(r.ok, false); said.push(r.reason.split('\n')[0].slice(0, 110)) }
  await no({ ...q, tx: JSON.parse((await s.prepareTransaction(q.tx)).stringify()) })
  const w = tx.witnesses.findIndex((x) => x.length > 100), bad = structuredClone(tx), at = 60; bad.witnesses[w] = bad.witnesses[w].slice(0, at) + (bad.witnesses[w][at] === '0' ? '1' : '0') + bad.witnesses[w].slice(at + 1)
  await no({ ...q, tx: bad }); await no({ ...other, tx })
  const old = await asked(s, new Date(Date.now() - (PROOF_AGE + 60) * 1000)); await no({ ...old, tx: await signed(s, old.tx) })
  console.log(said)
})
