import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { coreBudget, budgetLabel, coreSize } from '../bench/duel/size-policy.mjs'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const { sizes } = JSON.parse(read('bench/duel/results.json'))
const core = sizes.rows.find(row => row.file === 'trace.js')

test('5 KiB 预算严格按字节比较，显示值相同也能分辨超出 1 B', () => {
  assert.equal(coreBudget, 5120)
  assert.equal(budgetLabel, '5 KiB')
  assert.equal(coreSize(5119).margin, '剩余 1 B')
  assert.deepEqual(coreSize(5120), { label: '5.0 KB', fits: true, margin: '剩余 0 B' })
  assert.deepEqual(coreSize(5121), { label: '5.0 KB', fits: false, margin: '超出 1 B' })
})

test('发布的压缩读数对应当前单文件内核，并符合预算', () => {
  assert.equal(createHash('sha256').update(read('trace.js')).digest('hex'), core.sha256)
  assert.ok(Number.isInteger(core.minGzip) && core.minGzip > 0)
  assert.ok(coreSize(core.minGzip).fits)
})

test('首页、README、协议和报告使用相同的体积和精确字节数', () => {
  const { label, margin } = coreSize(core.minGzip)
  const bytes = core.minGzip.toLocaleString('en-US') + ' B'
  for (const file of ['README.md', 'index.html', 'llms.txt', 'bench/RESULTS.md', 'bench/duel/RESULTS.md', 'docs/verification.md']) {
    const text = read(file)
    assert.ok(text.includes(label) && text.includes(bytes), file + ' 的体积与实测不符')
  }
  for (const file of ['README.md', 'bench/duel/RESULTS.md', 'docs/verification.md']) {
    const text = read(file)
    for (const value of [budgetLabel, coreBudget.toLocaleString('en-US') + ' B', margin])
      assert.ok(text.includes(value), file + ' 缺少当前预算或余量 ' + value)
  }
})
