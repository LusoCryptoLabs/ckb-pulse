// The organizer's part of a badge, on the testnet: makes the collection and names who may issue in it. Run away
// from the server, whose key can then only issue. Sends nothing without --send.
//   ORGANIZER_KEY_FILE=<file> node scripts/badges-setup.mjs <year, or lessons-1, lessons-5, lessons-25> <testnet address of the issuer> [--send]
import fs from 'node:fs'
import { ccc } from '@ckb-ccc/core'
import { Sorus } from 'ckb-sorus'
import { describe, levelOf } from '../badges.mjs'

/** Makes what is missing: the collection, then the issuer. Again with everything there, it does nothing. */
export async function setUp({ sorus, signer, year, issuer, send, log = console.log }) {
  const me = (await signer.getRecommendedAddressObj()).script.hash(), what = describe('year', String(year))
  const find = async () => (await sorus.collections(me)).find((c) => c.organizer === me && c.name === what.name)
  let c = await find()
  const run = async (name, draft) => { const r = await (send ? draft.send() : draft.check()); log(send ? 'sent' : 'would send', name, 'fee', String(r.fee), send ? r.hash : `${r.tx.toBytes().length} bytes`) }
  if (!c) { await run(`create "${what.name}", ${what.max} at most`, sorus.create(signer, { ...what, bound: true })); if (!send) return null; c = await find() }
  if (c.issuer !== issuer) await run(`issuer ${issuer}`, sorus.handOver(signer, c.id, { issuer }))
  return { organizer: me, collection: c.id }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/badges-setup.mjs')) {
  const [year, address] = process.argv.slice(2).filter((a) => !a.startsWith('--')), client = new ccc.ClientPublicTestnet({ url: 'https://testnet.ckb.dev/' })
  if (!(/^20\d\d$/.test(year) || levelOf(year)) || !address) throw new Error('usage: badges-setup.mjs <year | lessons-1 | lessons-5 | lessons-25> <issuer address> [--send]')
  const signer = new ccc.SignerCkbPrivateKey(client, fs.readFileSync(process.env.ORGANIZER_KEY_FILE, 'utf8').trim())
  console.log('PULSE_BADGES_ORGANIZER', (await signer.getRecommendedAddressObj()).script.hash())
  console.log(await setUp({ sorus: Sorus.testnet(client), signer, year, issuer: (await ccc.Address.fromString(address, client)).script.hash(), send: process.argv.includes('--send') }) ?? 'nothing was sent')
  process.exit(0)
}
