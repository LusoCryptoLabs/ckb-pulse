// The lessons badges on a throwaway local node, as in badges.mjs: real transactions, nothing public.
//   offckb node   (in another shell)      SORUS_REPO=<checkout of LusoCryptoLabs/sorus> node --test test-node/lessons.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Awards } from '../sorus-awards.mjs'
import { claimStore, describe, lessonsKey, round } from '../badges.mjs'
import { setUp } from '../scripts/badges-setup.mjs'
import { LEVELS, encodeLessons, isLessonsOf, lessonsCard } from '../lesson-badge.mjs'

const repo = pathToFileURL(process.env.SORUS_REPO + '/').href
const { local } = await import(new URL('devnet/shard/local.mjs', repo).href)
const { Sorus } = await import(new URL('devnet/sdk/index.mjs', repo).href)
const { client, people, deps, shard } = await local(), [, org, ana, rui, , issuer] = people, type = await shard()
const fresh = () => new Sorus({ client, shard: type, deps }), own = async (s) => (await s.getRecommendedAddressObj()).script.hash()
const [A, R, ORG, ISSUER] = await Promise.all([ana, rui, org, issuer].map(own)), X = { lessons: 7, projects: 3, first: '2026-03-02' }
const claim = (uid, login, owner, n) => ({ year: lessonsKey(n), uid, login, owner, address: '', content: encodeLessons({ ...X, login }, n), at: 0, number: null })
const ids = {}, go = (store, send = true) => { const sorus = fresh(); return round({ store, sorus, organizer: ORG, awards: new Awards({ sorus, signer: issuer, organizer: ORG, describe: (k, y) => ({ ...describe(k, y), id: ids[y] ?? 'none' }) }), send, log: () => {}, ids }) }
const store = claimStore(fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-')))

test('the three collections are made once, bound, each with its name and the issuer', async () => {
  for (const n of LEVELS) { const r = await setUp({ sorus: fresh(), signer: org, year: lessonsKey(n), issuer: ISSUER, send: true, log: () => {} }); ids[lessonsKey(n)] = r.collection }
  const all = await fresh().collections(ORG)
  for (const n of LEVELS) { const c = all.find((x) => x.id === ids[lessonsKey(n)]); assert.deepEqual([c.name, c.issuer, c.rules.bound], [`CKB Pulse Lessons ${n}`, ISSUER, true]) }
  const now = await fresh().root(); await setUp({ sorus: fresh(), signer: org, year: 'lessons-5', issuer: ISSUER, send: true, log: () => {} }); assert.equal(await fresh().root(), now, 'again, it does nothing')
})
test('two levels reach the wallet, and the card drawn from the chain is the card shown', async () => {
  const root = await fresh().root()
  for (const n of [1, 5]) store.add(claim(1, 'ana', A, n))
  store.add(claim(2, 'rui', R, 1)); await go(store, false); assert.equal(await fresh().root(), root, 'a rehearsal changes nothing')
  await go(store); await go(store); assert.equal(store.waiting().length, 0)
  const mine = (await fresh().badgesOf(A)).filter((b) => Object.values(ids).includes(b.collection)); assert.equal(mine.length, 2)
  for (const b of mine) { assert.ok(isLessonsOf(b.content, 'ana')); const c = store.all().find((x) => x.uid === 1 && x.collection === b.collection); assert.equal(lessonsCard(b.content, { login: 'ana' }), lessonsCard(c.content, { login: 'ana' })) }
})
test('with the file lost, the chain says who has one', async () => {
  const lost = claimStore(fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-'))), root = await fresh().root(); lost.add(claim(1, 'ana', A, 5)); await go(lost)
  assert.equal(await fresh().root(), root); assert.ok(lost.all()[0].number)
})
