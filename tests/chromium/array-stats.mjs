import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { rotate } from './vue/order.mjs'
import { original, reference } from './vue/cold-stats.mjs'
import { percentile } from './timing.mjs'

export const methods = ['filter', 'map', 'reduce', 'forEach', 'some', 'every', 'find']
export const versions = ['previous', 'current']
export const sha = data => createHash('sha256').update(data).digest('hex')
export const root = new URL('../../', import.meta.url)
const file = name => sha(readFileSync(new URL(name, root)))
export const hashes = {
  current: file('trace.js'), previous: original,
  driver: file('tests/chromium/arrays.mjs'), stats: file('tests/chromium/array-stats.mjs')
}

// A method always reads the last value, even with short-circuiting. The measured
// interval includes invalidation, the computed getter, and committing the new text.
export function readMarks(events, order) {
  return order.map(method => {
    function at(key) {
      const marks = events.filter(e => e.name === method + ':' + key)
      assert.equal(marks.length, 1)
      return marks[0].ts
    }
    const us = at('dom') - at('start')
    assert.ok(us > 0)
    return { method, ms: us / 1000 }
  })
}

export function summarize(data) {
  const { rounds, samples } = data
  assert.equal(data.reference, reference)
  assert.deepEqual(data.hashes, hashes)
  assert.equal(rounds, 28)
  assert.equal(samples.length, rounds * versions.length)
  for (const [i, row] of samples.entries()) {
    const round = Math.floor(i / versions.length)
    assert.equal(row.round, round)
    assert.equal(row.version, rotate(versions, round)[i % versions.length])
    assert.deepEqual(row.values.map(x => x.method), rotate(methods, round))
    assert.ok(row.values.every(x => Number.isFinite(x.ms) && x.ms > 0))
    assert.equal(row.after, 0)
    assert.match(row.digest, /^[0-9a-f]{64}$/)
  }
  return methods.map(method => {
    const record = { method }
    for (const key of versions) {
      const readings = samples.filter(x => x.version === key).map(x => x.values.find(r => r.method === method).ms)
      record[key] = percentile(readings)
      record[key + '95'] = percentile(readings, .95)
    }
    return record
  })
}
