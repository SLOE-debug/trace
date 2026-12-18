// Exercise the documented modules as written, with the browser's real click/change timing.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { base, launch, settle } from './browser.mjs'

const { browser, page, check } = await launch()
const examples = ['README.md', 'llms.txt', 'docs/practical.md', 'docs/bind.md']
try {
  page.setDefaultTimeout(5000)
  for (const [index, file] of examples.entries()) {
    const source = readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
    const code = source.match(/```js\r?\n([\s\S]+?)```/)[1]
    const url = base + 'guide-' + index
    await page.route(url + '.html', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><main id="app"></main>' +
        '<script type="module" src="./guide-' + index + '.js"></script>'
    }))
    await page.route(url + '.js', route => route.fulfill({ contentType: 'text/javascript', body: code }))
    await page.goto(url + '.html')
    await settle(page)
    check()
    if (file === 'README.md') {
      await page.locator('input').check()
      assert.equal(await page.locator('h1').innerText(), '待办 0')
      await page.locator('button').click()
      assert.equal(await page.locator('h1').innerText(), '待办 1')
      assert.equal(await page.locator('input').isChecked(), false)
    } else if (file === 'llms.txt') {
      await page.getByText('改名', { exact: true }).click()
      assert.equal(await page.locator('.row').innerText(), '已确认')
      await page.getByText('撤销', { exact: true }).click()
      assert.equal(await page.locator('.row').innerText(), '草稿')
    } else if (file === 'docs/bind.md') {
      await page.locator('input').first().fill('改好标题')
      assert.equal(await page.locator('output').textContent(), '改好标题')
      assert.equal(await page.locator('[contenteditable]').textContent(), '改好标题')
      await page.locator('input[type=checkbox]').uncheck()
      assert.deepEqual(await page.locator('select[multiple]').evaluate(el => el.selectedOptions.length), 0)
      await page.getByText('反转', { exact: true }).click()
      assert.equal(await page.locator('select:not([multiple])').inputValue(), '周晴')
      assert.equal(await page.locator('select:not([multiple])').evaluate(el => el.selectedIndex), 1)
      await page.getByText('撤销', { exact: true }).click()
      assert.equal(await page.locator('select:not([multiple])').evaluate(el => el.selectedIndex), 0)
    } else {
      assert.ok(await page.evaluate(() => document.querySelector('circle') instanceof SVGCircleElement))
      await page.locator('input').press('ArrowRight')
      assert.equal(await page.locator('circle').getAttribute('r'), '13')
    }
    check()
    console.log(file, '示例通过')
  }
} finally { await browser.close() }
