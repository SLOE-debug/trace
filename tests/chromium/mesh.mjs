import assert from 'node:assert/strict'
import { base, launch, settle } from './browser.mjs'

const { page, browser, cdp, check } = await launch()
const get = selector => page.locator(selector)
const title = get('[data-card="101"] .inline-title')
const form = get('#editor [data-field="title"]')
const pin = get('[data-pin="101"] input')
const task = i => get('[data-card="101"] li').nth(i)
const click = name => get(`[data-do="${name}"]`).click()
const ids = selector => page.locator(selector).evaluateAll(list => list.map(el => ({ ...el.dataset })))

async function green() {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await get('#health').getAttribute('data-state'), 'ok', await get('#problem').textContent())
  check()
}

async function arrows() {
  const list = get('[data-card="101"] ul')
  const initial = await ids('[data-card="101"] li')
  const start = await page.evaluate(() => scrollY)
  for (const [i, title] of [[0, '下移'], [1, '上移']]) {
    const button = task(i).locator('[title="' + title + '"]')
    await button.hover()
    await button.click()
    const frames = await list.evaluate(async el => {
      const result = []
      for (let frame = 0; frame < 8; frame++) {
        await new Promise(requestAnimationFrame)
        result.push({
          scroll: scrollY,
          buttons: [...el.querySelectorAll('.mini-actions .reorder')]
            .map(b => {
              const rect = b.getBoundingClientRect(), css = getComputedStyle(b)
              return {
                disabled: b.disabled, x: rect.x, y: rect.y, animations: b.getAnimations().length,
                color: css.color, background: css.backgroundColor, opacity: css.opacity
              }
            }),
          health: document.querySelector('#health').dataset.state
        })
      }
      return result
    })
    for (const frame of frames) {
      assert.equal(frame.scroll, start)
      assert.equal(frame.health, 'ok')
      assert.equal(frame.buttons.length, initial.length * 2)
      assert.ok(frame.buttons.every(b => b.animations === 0), '换位按钮出现残留颜色过渡')
      assert.ok(frame.buttons.every((b, j, items) => b.disabled === (j === 0 || j === items.length - 1)))
      assert.deepEqual(frame.buttons, frames[0].buttons)
    }
    const swapped = [initial[1], initial[0], ...initial.slice(2)]
    assert.deepEqual(await ids('[data-card="101"] li'), i === 0 ? swapped : initial)
    await green()
  }
  console.log('上移和下移逐帧检查通过，按钮无渐变闪动、滚动跳变或自检报警')
}

async function editing() {
  await green()
  const initial = await title.inputValue()
  await title.focus()
  await title.press('End')
  await cdp.send('Input.imeSetComposition', { text: 'ce', selectionStart: 2, selectionEnd: 2 })
  await cdp.send('Input.imeSetComposition', { text: 'ceshi', selectionStart: 5, selectionEnd: 5 })
  await settle(page)
  assert.equal(await get('#health').getAttribute('data-state'), 'editing')
  assert.equal(await form.inputValue(), initial)
  await cdp.send('Input.insertText', { text: '测试' })
  await green()
  assert.ok(await title.evaluate(el => el === document.activeElement && el.selectionStart === el.value.length))
  assert.equal(await pin.inputValue(), initial + '测试')
  assert.equal(await form.inputValue(), initial + '测试')
  await page.keyboard.press('Control+z')
  await green()
  assert.equal(await form.inputValue(), initial)
  await page.keyboard.press('Control+y')
  await green()
  assert.equal(await form.inputValue(), initial + '测试')
  await title.press('Home')
  await title.press('ArrowRight')
  await page.keyboard.insertText('中间')
  await green()
  assert.equal(await title.evaluate(el => el.selectionStart), 3)
  await form.fill('主编辑器')
  await green()
  assert.equal(await pin.inputValue(), '主编辑器')
  await pin.fill('从置顶输入')
  await green()
  const editable = get('#timeline [contenteditable]')
  await editable.fill('镜像输入')
  await green()
  assert.equal(await title.inputValue(), '镜像输入')
  await get('[data-field="hours"]').fill('9.5')
  await get('[data-field="progress"]').press('ArrowRight')
  await get('[data-field="review"]').click()
  await get('input[name="priority"][value="低"]').check()
  await get('[name="tags"][value="验收"]').check()
  await get('select[multiple]').selectOption(['设计', '开发', '验收'])
  await click('remove-tag')
  await green()
  assert.equal(await get('[data-card="101"] .tag-names').innerText(), '设计 · 验收')
  await get('#editor [data-field="owner"]').selectOption('3')
  await green()
  const note = get('textarea')
  await note.fill('第一次输入')
  await note.fill('保留这次输入')
  await page.waitForFunction(() => document.querySelector('[data-focus-note]').textContent === '保留这次输入')
  await green()
  const member = get('[data-member="1"] input')
  await member.fill('  赵澄  ')
  await member.press('Tab')
  await green()
  assert.equal(await member.inputValue(), '赵澄')
  console.log('Chrome 输入法合成、四处编辑、光标、全控件、快捷撤销与重做通过')
}

async function actions() {
  for (const name of ['rename', 'member', 'move', 'burst', 'sort-members', 'add-member', 'hole']) {
    const before = await ids('[data-lane], [data-member], [data-card], [data-task]')
    await click(name)
    await green()
    const after = await ids('[data-lane], [data-member], [data-card], [data-task]')
    await click('undo')
    await green()
    assert.deepEqual(await ids('[data-lane], [data-member], [data-card], [data-task]'), before)
    await click('redo')
    await green()
    assert.deepEqual(await ids('[data-lane], [data-member], [data-card], [data-task]'), after)
  }
  await get('#people [data-member="3"] button').click()
  await green()
  await task(0).locator('input[type="text"]').fill('子任务已改名')
  await task(0).locator('input[type="checkbox"]').click()
  await task(0).locator('select').selectOption({ index: 1 })
  await task(0).locator('[title="下移"]').click()
  await green()
  assert.equal(await task(1).locator('input[type="text"]').inputValue(), '子任务已改名')
  await task(1).locator('[title="上移"]').click()
  await task(0).locator('[title="删除子任务"]').click()
  await green()
  await get('[data-card="101"] .task-actions button').first().click()
  await get('[data-card="101"] .task-actions button').last().click()
  await green()
  await get('[data-card="105"] .pick').click()
  await green()
  await get('#editor [data-field="title"]').fill('切换后的卡片')
  await green()
  assert.equal(await get('[data-pin="105"] input').inputValue(), '切换后的卡片')
  await get('[data-card="106"] [title="列内置顶"]').click()
  await green()
  await get('[data-lane="3"] .lane-heading button').last().click()
  await get('[data-lane="3"] .lane-heading button').first().click()
  await green()
  await get('[data-queue="101"]').click()
  await green()
  console.log('压力按钮、成员池、动态下拉框、跨列和子任务编辑、原对象删除及撤销重做通过')
}

async function tamper() {
  for (const [selector, property, value, message] of [
    ['#editor select[data-field="owner"]', 'selectedIndex', -1, '编辑面板 负责人'],
    ['[data-pin] input', 'value', '坏标题', '置顶标题'],
    ['[data-task] input[type="text"]', 'value', '旧值', '子任务'],
    ['[data-total="rate"]', 'textContent', '0x', '完成率'],
    ['[data-task] select option', 'textContent', '错名', '选项名称']
  ]) {
    const el = get(selector).first()
    const old = await el.evaluate((node, key) => node[key], property)
    await el.evaluate((node, args) => { node[args[0]] = args[1] }, [property, value])
    await get('#health').click()
    assert.equal(await get('#health').getAttribute('data-state'), 'error')
    assert.ok((await get('#problem').innerText()).includes(message), await get('#problem').innerText())
    await el.evaluate((node, args) => { node[args[0]] = args[1] }, [property, old])
    await get('#health').click()
    await green()
  }
  console.log('人工破坏选中项、置顶框、子任务、汇总和选项名称，自检均能点名并恢复')
}

async function stress() {
  const result = await page.evaluate(async () => {
    const { sandbox, unmount } = await import('./page.js')
    const { mount, subscriptions } = await import('../trace.js')
    const root = document.querySelector('main')
    const cycle = async () => {
      await Promise.resolve()
      await Promise.resolve()
      document.getElementById('health').click()
      if (document.querySelector('#health').dataset.state !== 'ok') throw Error(document.querySelector('#problem').textContent)
    }
    const click = name => document.querySelector('[data-do="' + name + '"]').click()
    unmount()
    const baseline = subscriptions()
    let maximum = 0
    for (let round = 0; round < 24; round++) {
      const off = mount(root, sandbox)
      await cycle()
      const live = subscriptions()
      maximum = Math.max(maximum, live)
      for (const name of ['move', 'member', 'burst', 'rename', 'undo', 'undo', 'undo', 'undo', 'redo', 'redo', 'redo', 'redo']) {
        click(name)
        await cycle()
      }
      off()
      await Promise.resolve()
      if (root.childNodes.length || subscriptions() !== baseline) throw Error('第 ' + round + ' 轮仍有残留')
    }
    return { baseline, maximum, after: subscriptions() }
  })
  assert.equal(result.baseline, result.after)
  check()
  console.log('24 轮重复挂载和 288 次连击，订阅数', result)
}

async function lab() {
  await page.goto(base + 'lab/#bindings')
  await get('#pin-title').fill('实战修改')
  assert.equal(await get('#bindings [data-field="title"]').inputValue(), '实战修改')
  await get('#flip-people').click()
  await get('#add-person').click()
  assert.equal(await get('#bindings select[data-field="owner"]').inputValue(), '1')
  await get('#flip-tags').click()
  assert.equal(await get('#bindings .tag-preview span').first().innerText(), '联调')
  await get('#bind-undo').click()
  assert.equal(await get('#bindings .tag-preview span').first().innerText(), '设计')
  check()
  console.log('实战示例的双向绑定、选项变动和数组撤销通过')
}

try {
  page.setDefaultTimeout(10000)
  await page.goto(base + 'mesh/')
  await settle(page)
  await arrows()
  await editing()
  await actions()
  await tamper()
  await stress()
  await lab()
} finally { await browser.close() }
