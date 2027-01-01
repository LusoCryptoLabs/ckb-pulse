// The lessons badge: the 32 bytes, who taught what, and the card.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LEVELS, reached, teachersOf, encodeLessons, decodeLessons, isLessonsOf, lessonsCard } from '../lesson-badge.mjs'
import { encodeYear, isOf } from '../year-badge.mjs'

const X = { login: 'Octo-Cat', lessons: 31, projects: 14, first: '2026-09-24' }, DAY = Date.UTC(2027, 0, 1)

test('the 32 bytes give every number back, and name one login', () => {
  const c = encodeLessons(X, 25, DAY), d = decodeLessons(c)
  assert.match(c, /^0x[0-9a-f]{64}$/)
  assert.deepEqual([d.level, d.day, d.lessons, d.projects, d.month, d.year], [25, '2027-01-01', 31, 14, 8, 2026])
  assert.ok(isLessonsOf(c, 'octo-cat')); assert.ok(!isLessonsOf(c, 'octo-cat2')); assert.ok(!isLessonsOf('0x' + '00'.repeat(32), 'octo-cat'))
})
test('it is not read as a year badge, nor a year badge as it', () => {
  assert.ok(!isOf(encodeLessons(X, 1, DAY), 'octo-cat'))
  const year = encodeYear({ login: 'octo-cat', year: 2026, commits: 5, months: [5, ...Array(11).fill(0)], best: 0, weeks: 1, top: null, rank: 1, people: 1, since: '2026-01' })
  assert.ok(isOf(year, 'octo-cat')); assert.ok(!isLessonsOf(year, 'octo-cat'))
})
test('a level not reached is refused, and so are numbers that do not fit', () => {
  assert.deepEqual([0, 1, 4, 5, 24, 25, 99].map((n) => reached(n).length), [0, 1, 1, 2, 2, 3, 3])
  for (const [x, l] of [[{ ...X, lessons: 24 }, 25], [X, 2], [{ ...X, lessons: 65536 }, 1], [{ ...X, first: '2026-13' }, 1], [{ ...X, first: '1999-01' }, 1]]) assert.throws(() => encodeLessons(x, l, DAY))
})
test('a lesson counts once for a person, for each who wrote a commit of it, and never for who is left out', () => {
  const s = (repo, hash, date) => ({ repo, hash, date }), a = { login: 'ana', id: 1 }
  const lessons = [{ id: 'l1', sources: [s('o/x', '1', '2026-03-02'), s('o/x', '2', '2026-02-01')] }, { id: 'l2', sources: [s('O/X', '3', '2026-05-01'), s('o/y', '4', '2026-06-01')] }, { id: 'l3', sources: [s('o/z', '5', '2026-01-01')] }]
  const t = teachersOf(lessons, { 'o/x@1': a, 'o/x@2': { login: 'Ana', id: 1 }, 'O/X@3': a, 'o/y@4': { login: 'rui', id: 2 }, 'o/z@5': { login: 'bot', id: 3 } }, (l) => l === 'bot')
  assert.deepEqual([...t.values()].map((x) => [x.id, x.lessons, x.projects, x.first]), [[1, 2, 1, '2026-02-01'], [2, 1, 1, '2026-06-01']])
})
test('the card draws one fix for each of its level, above the number, and lets nothing in', () => {
  for (const l of LEVELS) {
    const svg = lessonsCard(encodeLessons(X, l, DAY), { login: 'Octo-Cat' }), r = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="[\d.]+" fill="(#E10600|#F4F1EB)"/g)]
    assert.equal(r.filter((x) => x[5] === '#E10600').length, l)
    for (const [, x, y, w, h] of r) { assert.ok(+x + +w <= 720, 'inside the card'); assert.ok(+y + +h <= 480, 'above the number') }
    assert.ok(svg.includes('>@Octo-Cat<')); assert.ok(!lessonsCard(encodeLessons(X, l, DAY), { login: 'someone' }).includes('someone'))
    assert.ok(!lessonsCard(encodeLessons(X, l, DAY), { words: { lessons: '<script>' } }).includes('<script>'))
  }
})
