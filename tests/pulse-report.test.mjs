import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summary } from './chromium/timing.mjs'

const read = file => JSON.parse(readFileSync(new URL('../bench/pulse/' + file, import.meta.url)))
const profile = read('profile.json'), memory = read('memory.json')

test('工作台和独立倒序测试的 13 组呈现时间可从 325 个帧样本复算', () => {
  const names = ['bench-reverse']
  for (const mode of ['full', 'virtual']) {
    for (const kind of ['field', 'direction']) {
      for (const field of ['id', 'priority', 'hours']) names.push([mode, kind, field].join('-'))
    }
  }
  assert.deepEqual(Object.keys(profile.samples).sort(), names.sort())
  for (const id of names) {
    const rows = profile.samples[id]
    assert.equal(rows.length, 25)
    assert.equal(new Set(rows.map(row => row.frame)).size, rows.length)
    assert.ok(rows.every(r => r.frame && r.dom <= r.paintEnd && r.paintEnd <= r.present))
    assert.deepEqual(summary(rows), profile.summary[id])
  }
})

test('完整和按需两种工作台轮流挂载 24 轮，旧行、监听和订阅回到基线', () => {
  assert.equal(profile.version, memory.version)
  const [base, ...rows] = memory.samples
  assert.equal(base.stage, 'start')
  assert.equal(rows.length, 48)
  for (let i = 0; i < 24; i++) {
    const live = rows[i * 2], idle = rows[i * 2 + 1]
    const mode = i % 2 ? 'virtual' : 'full'
    assert.equal(live.stage, mode)
    assert.equal(live.mounts, profile.mounts[mode].mounted)
    assert.equal(live.subscriptions, profile.mounts[mode].subscriptions)
    assert.equal(live.held, 3)
    assert.equal(idle.stage, 'idle')
    assert.equal(idle.observed, (i + 1) * 3)
    for (const key of ['held', 'subscriptions', 'jsEventListeners', 'mounts'])
      assert.equal(idle[key], base[key])
  }
})
