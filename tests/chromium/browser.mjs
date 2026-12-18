// Optional lab only. No browser driver or comparison library is imported by the site.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

export const base = (process.env.TRACE_BASE || 'http://127.0.0.1:4173').replace(/\/+$/, '') + '/'
export async function launch() {
  const [, , executablePath, driver] = process.argv
  if (!executablePath || !driver) throw Error('请依次传入 Chromium 和 playwright-core/index.mjs 的路径')
  const { chromium } = await import(pathToFileURL(resolve(driver)))
  const browser = await chromium.launch({
    executablePath: resolve(executablePath), headless: true, args: ['--enable-precise-memory-info']
  })
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }, locale: 'zh-CN', deviceScaleFactor: 1
    })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const check = () => { if (errors.length) throw Error(errors.join('\n')) }
    return { browser, cdp, page, check }
  } catch (error) {
    await browser.close()
    throw error
  }
}

export async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
  })
}

export function save(name, data, compress = false) {
  if (!process.env.OUT_DIR) return
  const folder = resolve(process.env.OUT_DIR)
  mkdirSync(folder, { recursive: true })
  const path = resolve(folder, name + (compress ? '.json.gz' : '.json'))
  writeFileSync(path, compress ? gzipSync(JSON.stringify(data)) : JSON.stringify(data, null, 2))
}

export async function capture({ cdp, page, check }, name, exercise, extraCategories = []) {
  const events = []
  const collect = packet => events.push(...packet.value)
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
  cdp.on('Tracing.dataCollected', collect)
  await cdp.send('Tracing.start', {
    categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', ...extraCategories].join(','),
    transferMode: 'ReportEvents'
  })
  try {
    await exercise()
    await settle(page)
    check()
  } finally {
    await cdp.send('Tracing.end')
    await done
    cdp.off('Tracing.dataCollected', collect)
  }
  save(name, { traceEvents: events }, true)
  return events
}
