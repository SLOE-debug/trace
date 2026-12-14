// Run only when the user chooses the layout check. Keep the real workbench untouched.
export async function checkLayout(report) {
  const frame = document.createElement('iframe')
  frame.className = 'layout-fixture'
  frame.width = 1440
  frame.height = 900
  frame.inert = true
  const ready = new Promise((resolve, reject) => {
    frame.onload = resolve
    frame.onerror = () => reject(Error('无法加载测试工作台'))
  })
  frame.src = '../'
  document.body.append(frame)

  try {
    await ready
    const win = frame.contentWindow, doc = frame.contentDocument
    const get = selector => doc.querySelector(selector)
    const style = element => win.getComputedStyle(element)
    const rect = selector => get(selector).getBoundingClientRect()
    const assert = (ok, message) => { if (!ok) throw Error(message) }
    await doc.fonts.ready
    assert(win.innerWidth === 1440 && win.innerHeight === 900, '测试窗口尺寸不正确')
    assert(get('tbody')?.rows.length === 1000, '工作台加载不完整')
    const body = get('tbody'), list = get('.table-wrap')
    const live = () => [...body.querySelectorAll('[data-live]')]
    const settle = async () => {
      for (let i = 0; i < 3; i++) await new Promise(resolve => win.requestAnimationFrame(resolve))
    }
    await settle()
    assert(live().length < 32 && live().length > 10 && list.scrollHeight === 48040 &&
      live().every(tr => tr.getBoundingClientRect().height === 48), '列表可见范围或行高错误')
    const first = body.rows[0]
    list.scrollTop = list.scrollHeight
    await settle()
    assert(live().at(-1).id === 'ticket-1' && rect('thead').top === rect('.table-wrap').top + 1,
      '末行或固定表头显示错误')
    get('#direction').click()
    await settle()
    assert(list.scrollTop === 0 && live()[0].id === 'ticket-1' && body.rows[999] === first,
      '排序没有正确回到顶部或替换了原行')
    get('#direction').click()
    await settle()
    report('完整工作台的 1,000 行全部保留，行高 48 像素，末行、固定表头和排序位置正确')

    const selects = doc.querySelectorAll('.select > select')
    assert(selects.length === 4, '下拉框数量不正确')
    for (const select of selects) {
      const css = style(select)
      const icon = select.parentElement.querySelector('.icon:last-child')
      const field = select.getBoundingClientRect(), arrow = icon.getBoundingClientRect()
      assert(css.appearance === 'none' && style(select.parentElement).overflow === 'clip' &&
        select.parentElement.clientHeight === select.offsetHeight, '下拉框可能露出原生箭头')
      assert(css.paddingTop === css.paddingBottom && Math.abs((field.top + field.bottom) -
        (arrow.top + arrow.bottom)) <= 2, '文字或箭头未居中')
    }
    const search = get('#search')
    const css = style(search)
    const ctx = doc.createElement('canvas').getContext('2d')
    ctx.font = css.fontSize + ' ' + css.fontFamily
    const available = search.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
    assert(ctx.measureText(search.placeholder).width <= available &&
      rect('#search').right <= rect('.search kbd').left, '搜索提示空间不足')
    report('四个下拉框关闭原生箭头，搜索提示与快捷键各有足够的空间')

    get('#fail').click()
    assert(get('#trace-body').hidden && get('.notice').textContent.includes('已回滚') &&
      rect('.notice').top >= 56 && rect('.notice').height > 0, '折叠抽屉时未显示顶部回滚提示')
    get('.trace-toggle').click()
    const top = rect('.trace-toggle').top
    const tools = [...doc.querySelectorAll('.tools > *')].map(el => el.getBoundingClientRect())
    assert(tools.every(r => r.height > 0 && r.top >= 56 && r.bottom <= top + 1), '辅助区被追踪抽屉遮挡')
    assert(rect('[name=note]').bottom <= rect('.editor-actions').top + 1, '工单说明被表单底栏遮挡')
    assert(doc.documentElement.scrollHeight <= 900, '整页出现滚动条')
    report('1440 × 900 下回滚提示、快捷键、模拟按钮和工单说明可见')

    frame.height = 520
    await new Promise(resolve => requestAnimationFrame(resolve))
    assert(win.innerHeight === 520, '短窗口尺寸不正确')
    const bottom = rect('.trace-toggle').top
    const filters = get('.sidebar-main')
    filters.scrollTop = filters.scrollHeight
    assert(rect('#sort').bottom <= rect('.sidebar-main').bottom + 1 &&
      rect('#fail').bottom <= bottom + 1, '短窗口无法访问排序或模拟按钮')
    report('1440 × 520 下可以滚动左侧筛选区并访问底部按钮')

    get('.trace-toggle').click()
    get('[aria-label="关闭详情"]').click()
    frame.height = 900
    for (const w of [1080, 1120, 1200, 1240, 1241]) {
      frame.width = w
      await settle()
      const last = rect('thead th:last-child')
      assert(list.scrollWidth <= list.clientWidth && last.right <= rect('.table-wrap').right,
        w + ' 像素时工时列溢出')
      live()[0].querySelector('.ticket-title').click()
      await settle()
      assert((style(get('.details')).position === 'absolute') === (w <= 1240), '详情面板断点不正确')
      get('[aria-label="关闭详情"]').click()
      await settle()
    }
    report('1080 至 1241 像素宽度下工时列完整，详情可打开并关闭')
  } finally {
    frame.remove()
  }
}
