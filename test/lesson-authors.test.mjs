// Who wrote the commits of the lessons, with GitHub played here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { lessonAuthors } from '../lesson-authors.mjs'

const s = (repo, hash) => ({ repo, hash }), ana = { object: { author: { user: { login: 'ana', databaseId: 1 } } } }
test('each commit is asked for once; one with no account again after a week; nothing odd is asked', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'la-')), asked = [], clock = { t: 1e12 }
  let down = false
  const fetcher = async (_, o) => { const q = JSON.parse(o.body).query; asked.push((q.match(/c\d+:/g) || []).length); return down ? { ok: false, status: 502 } : { ok: true, json: async () => ({ data: { c0: ana, c1: { object: { author: { user: null } } }, c2: null, c3: { ...ana, isPrivate: true } } }) } }
  const list = [{ sources: [s('o/a', 'abcdef1'), s('o/a', 'abcdef2'), s('o/gone', 'abcdef3'), s('o/shut', 'abcdef4'), s('o/a"){x}', 'abcdef5'), s('o/a', 'main')] }]
  const make = () => lessonAuthors({ dir, lessons: () => list, token: 't', offline: true, fetcher, clock: () => clock.t, log: () => {} })
  const a = make(); await a.look(); assert.deepEqual(asked, [4]); assert.deepEqual(a.of(), { 'o/a@abcdef1': { id: 1, login: 'ana' } })
  const b = make(); assert.deepEqual(b.of(), a.of()); await b.look(); assert.equal(asked.length, 1, 'kept on disk')
  clock.t += 8 * 864e5; down = true; await b.look(); assert.equal(asked.at(-1), 3); assert.deepEqual(b.of(), a.of(), 'an answer that fails takes nothing away')
  fs.rmSync(dir, { recursive: true, force: true })
})
