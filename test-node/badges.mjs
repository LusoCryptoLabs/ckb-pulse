// The year badge on a throwaway local node, with the scripts of Sorus deployed there: real transactions, nothing public.
//   offckb node   (in another shell)      SORUS_REPO=<checkout of LusoCryptoLabs/sorus> node --test test-node/badges.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Awards } from '../sorus-awards.mjs'
import { claimStore, describe, round } from '../badges.mjs'
import { setUp } from '../scripts/badges-setup.mjs'
import { encodeYear, isOf, yearCard } from '../year-badge.mjs'

const repo = pathToFileURL(process.env.SORUS_REPO + '/').href
const { local } = await import(new URL('devnet/shard/local.mjs', repo).href)
const { Sorus } = await import(new URL('devnet/sdk/index.mjs', repo).href)
const { client, people, deps, shard } = await local(), [, org, ana, rui, , issuer] = people, type = await shard()
const fresh = () => new Sorus({ client, shard: type, deps }), own = async (s) => (await s.getRecommendedAddressObj()).script.hash()
const X = { login: 'x', year: 2026, commits: 521, months: [0, 0, 17, 11, 0, 2, 1, 0, 43, 103, 334, 10], best: 10, weeks: 18, top: 4, rank: 12, people: 362, since: '2025-11' }
const claim = (uid, login, owner) => ({ year: 2026, uid, login, owner, address: '', content: encodeYear({ ...X, login, commits: 100 + uid }), at: 0, number: null })
const logs = [], go = (store, send = true) => { const sorus = fresh(); return round({ store, sorus, organizer: ORG, awards: new Awards({ sorus, signer: issuer, organizer: ORG, describe }), send, log: (o, m) => logs.push([m, o]) }) }
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'badges-'))
const A = await own(ana), R = await own(rui), ORG = await own(org), ISSUER = await own(issuer)

test('the organizer makes the collection and names the issuer, whose key can do neither', async () => {
  const store = claimStore(dir()), root = await fresh().root(), up = (send, signer = org) => setUp({ sorus: fresh(), signer, year: 2026, issuer: ISSUER, send, log: (...a) => logs.push(a) }); store.add(claim(9, 'zoe', R))
  await go(store); assert.equal(await fresh().root(), root); assert.match(logs.at(-1)[1].err, /has not made the collection/)
  assert.equal(await up(false), null); assert.equal(await fresh().root(), root)
  const { collection } = await up(true), c = (await fresh().collections(ORG)).find((x) => x.id === collection); assert.equal(c.issuer, ISSUER); assert.equal(c.rules.bound, true); assert.equal(c.max, 10_000)
  const now = await fresh().root(); assert.equal((await up(true)).collection, collection); assert.equal(await fresh().root(), now, 'again, it does nothing')
  for (const o of [{ issuer: A }, { to: (await issuer.getRecommendedAddress()) }]) await assert.rejects(fresh().handOver(issuer, collection, o).build(), (e) => e.code === 'not-allowed')
})
test('rehearsed, given, and the card drawn from the chain is the card shown', async () => {
  const store = claimStore(dir()), root = await fresh().root(); store.add(claim(1, 'ana', A)); store.add(claim(2, 'rui', R))
  await go(store, false); assert.equal(await fresh().root(), root); console.log(logs.at(-1))
  await go(store); assert.equal(store.waiting().length, 0)
  const [b] = await fresh().badgesOf(A); assert.equal(b.rules.bound, true); assert.ok(isOf(b.content, 'ana')); assert.ok(!isOf(b.content, 'rui'))
  const c = store.all()[0]; assert.equal(yearCard(b.content, { login: 'ana', number: b.number }), yearCard(c.content, { login: 'ana', number: c.number }))
  assert.equal((await client.getTransaction(c.tx)).status, 'committed')
})
test('with the file lost, the chain says who has one', async () => {
  const store = claimStore(dir()), root = await fresh().root(); store.add(claim(1, 'ana', await own(people[4]))); store.add(claim(3, 'eva', R)); await go(store)
  assert.equal(await fresh().root(), root); assert.deepEqual(store.all().map((c) => [c.login, c.number]), [['ana', 1]])
})
test('a burned one is not given again, and it cannot be given away', async () => {
  const [b] = await fresh().badgesOf(A); await assert.rejects(fresh().give(ana, b.collection, b.number, R).build(), (e) => e.code === 'bound')
  await fresh().burn(ana, b.collection, b.number).send()
  const store = claimStore(dir()); store.add(claim(1, 'ana', A)); await go(store); assert.equal((await fresh().badgesOf(A)).length, 0)
})
