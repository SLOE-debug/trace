import { createTrace, each, html, mount, subscriptions } from '../trace.js'
import { bind, isEditing } from '../plugins/bind.js'

const wait = ms => new Promise(done => setTimeout(done, ms))
const flush = async () => { await Promise.resolve(); await Promise.resolve() }
function check(ok, name) {
  if (!ok) throw Error('双向绑定 · ' + name)
}
function send(node, type, value) {
  if (value !== undefined) node.value = value
  node.dispatchEvent(new Event(type, { bubbles: true }))
}

export async function checkBind(report) {
  const host = document.createElement('article')
  host.className = 'layout-fixture'
  document.body.append(host)
  const base = subscriptions()
  const ctx = createTrace('controls')
  const people = [{ id: 1, name: '李晨' }, { id: 2, name: '陈星' }]
  const alice = { title: '工单名称', done: false, choices: ['甲'], n: 2, owner: people[1], note: '初稿' }
  const bob = { ...alice, title: '另一张', choices: [], note: '新稿' }
  const field = (key, options) => bind(() => a.current, key, { ...options, tx: '录入', transaction: ctx.tx })
  let a, b
  const stop = mount(host, () => {
    a = ctx.store({ current: alice, people }, 'a')
    b = ctx.store({ item: alice, people }, 'b')
    return html`
      <input id="title" ref=${field('title')}>
      <input id="copy" ref=${bind(b.item, 'title')}>
      <div contenteditable="plaintext-only" id="editable" ref=${field('title')}></div>
      <input id="bool" type="checkbox" ref=${field('done')}>
      <input id="opt1" type="checkbox" value="甲" ref=${field('choices')}>
      <input id="opt2" type="checkbox" value="乙" ref=${field('choices')}>
      <select id="choices" multiple ref=${field('choices')}><option>甲</option><option>乙</option></select>
      <input type="number" id="number" ref=${field('n', { number: true })}>
      <input type="range" id="range" min="0" max="9" ref=${field('n')}>
      <input type="radio" id="one" name="n" value="1" ref=${field('n', { number: true })}>
      <input type="radio" id="two" name="n" value="2" ref=${field('n', { number: true })}>
      <select id="owner" ref=${field('owner', { by: m => m.id })}>
        ${each(() => b.people, m => m.id, m =>
          html`<option value=${m.id} .item=${m}>${() => m.name}</option>`)}
      </select>
      <select id="identity" ref=${field('owner')}>
        ${each(() => b.people, m => m.id, m => html`<option .item=${m}>${() => m.name}</option>`)}
      </select>
      <textarea id="lazy" ref=${field('note', { lazy: true, trim: true })}></textarea>
      <input id="delay" ref=${field('note', { debounce: 25 })}>`
  })
  const get = id => host.querySelector('#' + id)
  const title = get('title'), copy = get('copy'), rich = get('editable')
  const delay = get('delay'), lazy = get('lazy'), owner = get('owner')
  try {
    await flush()
    check(title.value === alice.title && rich.textContent === alice.title, '初值')
    title.focus()
    title.setSelectionRange(1, 3, 'backward')
    copy.value = '同步后的名称'
    send(copy, 'input')
    await flush()
    check(title.value === copy.value && document.activeElement === title && title.selectionStart === 1 &&
      title.selectionEnd === 3 && title.selectionDirection === 'backward', '远端编辑后原输入框光标跳动')
    send(title, 'compositionstart')
    send(title, 'input', '拼音 pin')
    check(isEditing(title) && b.item.title === '同步后的名称', '输入法未确认就写入状态')
    b.item.title = '后台更新'
    await flush()
    check(title.value === '拼音 pin', '远端写入打断输入法')
    send(title, 'compositionend', '拼音拼')
    send(title, 'input')
    await flush()
    check(b.item.title === '拼音拼' && rich.textContent === '拼音拼' && ctx.history.undoCount === 1, '合成结束重复入栈')
    check(ctx.undo(), '撤销失败')
    await flush()
    check(title.value === '后台更新' && rich.textContent === '后台更新', '撤销后镜像错误')
    rich.focus()
    const selection = document.getSelection()
    selection.setBaseAndExtent(rich.firstChild, 2, rich.firstChild, 2)
    b.item.title = '新内容测试'
    await flush()
    check(selection.anchorOffset === 2 && rich.contains(selection.anchorNode), '可编辑区光标跳动')
    rich.textContent = '<b>普通文字</b>'
    send(rich, 'input')
    await flush()
    check(copy.value === rich.textContent && !rich.querySelector('b'), '可编辑标题必须使用纯文本')
    report('文字与可编辑标题保留光标，中文合成期间不覆盖，完成只记一次撤销')

    get('bool').click()
    get('opt2').click()
    await flush()
    const choices = get('choices'), old = b.item.choices
    check(b.item.done && choices.selectedOptions.length === 2 && old.join() === '甲,乙', '单选与多选框')
    choices.options[0].selected = false
    send(choices, 'change')
    await flush()
    check(!get('opt1').checked && old === b.item.choices && old.join() === '乙', '多选列表丢失共享引用')
    ctx.undo()
    await flush()
    check(get('opt1').checked && old === b.item.choices && old.join() === '甲,乙', '数组撤销')
    b.item.choices.splice(1, 1)
    await flush()
    check(choices.selectedOptions.length === 1 && !get('opt2').checked, '数组变异没有更新控件')
    get('one').click()
    await flush()
    check(get('number').value === '1' && get('range').value === '1' && b.item.n === 1, '单选数字转换')
    send(get('range'), 'input', '6')
    await flush()
    check(b.item.n === 6 && !get('one').checked && !get('two').checked, '滑块编辑')
    send(get('number'), 'input', '')
    await flush()
    check(b.item.n === null && get('number').value === '', '空数值转换')
    send(get('number'), 'input', '2')
    await flush()
    check(get('two').checked, '数字转单选')
    report('复选框组和多选列表共享原数组，单选、布尔、数字和滑块可双向更新')

    const identity = get('identity')
    check(owner.value === '2' && identity.selectedIndex === 1, '动态选项初值')
    a.people.reverse()
    a.people[0].name = '陈雨'
    await flush()
    check(identity.selectedIndex === 0 && owner.selectedIndex === 0 && owner.selectedOptions[0].text === '陈雨', '选项重排或改名')
    const removed = a.people.shift()
    await flush()
    check(identity.selectedIndex === -1 && owner.selectedIndex === -1 && a.current.owner.id === 2, '暂缺选项不能改写模型')
    a.people.push(removed)
    await flush()
    check(owner.value === '2', '补回选项后应恢复选中')
    send(owner, 'change', '1')
    await flush()
    check(identity.selectedIndex === 0 && a.current.owner === a.people[0] && b.item.owner.id === 1, '选择成员丢失对象引用')
    report('动态下拉框按成员身份维护选择，支持跨入口排序、删除、重插和改名')

    send(lazy, 'input', '  延迟提交   ')
    check(b.item.note === '初稿', 'lazy 不能即时提交')
    send(lazy, 'change')
    await flush()
    check(delay.value === '延迟提交' && lazy.value === delay.value, 'trim 与 lazy 联用')
    const count = ctx.history.undoCount
    send(delay, 'input', '一')
    send(delay, 'input', '二')
    check(isEditing(delay) && b.item.note === '延迟提交', '防抖未等待')
    await wait(50)
    check(b.item.note === '二' && ctx.history.undoCount === count + 1, '防抖应合成一次事务')
    send(delay, 'input', '旧稿')
    a.current = bob
    await wait(50)
    check(bob.note === '新稿' && alice.note === '二' && delay.value === '新稿', '切换目标时旧任务写错对象')
    send(delay, 'input', '待取消')
    stop()
    send(title, 'input', '不应触发')
    await wait(50)
    check(bob.note === '新稿' && bob.title === '另一张' && !isEditing(delay), '卸载后监听或定时器未释放')
    report('延迟、去空格与防抖按事务提交，切换目标和卸载后无延迟写入')
  } finally {
    stop()
    host.remove()
  }
  check(subscriptions() === base && !ctx.history.canUndo && !ctx.history.canRedo, '卸载后仍有订阅或历史')
}
