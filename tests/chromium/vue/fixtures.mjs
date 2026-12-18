// Optional, external production controls. The deployed site never imports this directory.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { base, settle } from '../browser.mjs'

const templates = {
  list: `<div v-for="r in s.rows" :key="r.id" v-memo="[r.title, r.id === s.current]"
    :data-id="r.id" :data-current="r.id === s.current ? '' : null">
    <span>{{r.id}}</span><span>{{r.title}}</span><span>{{r.owner}}</span><span>{{r.hours}}</span>
  </div>`,
  four: `<div v-for="r in s.rows" :key="r.id" v-memo="[r.code, r.title, r.owner, r.hours, r.id === s.current]"
    :data-id="r.id" :data-current="r.id === s.current ? '' : null">
    <span>{{r.code}}</span><span>{{r.title}}</span><span>{{r.owner}}</span><span>{{r.hours}}</span>
  </div>`,
  cards: `<div v-for="c in s.rows" :key="c.id" :data-id="c.id">
    <span>{{c.owner.name}}</span><span v-for="t in c.tasks" :key="t.id" :data-task="t.id">{{t.title}} {{t.owner.name}}</span>
  </div>`,
  form: `<div v-for="i in s.copies" :key="i" :data-id="i">
    <input type="text" v-model="s.card.title"><input type="checkbox" value="A" v-model="s.card.tags">
    <input type="checkbox" value="B" v-model="s.card.tags"><select v-model="s.card.owner">
      <option v-for="p in s.people" :key="p.id" :value="p.id">{{p.name}}</option>
    </select>
  </div>`
}

export const modules = resolve(process.argv[4])
const require = createRequire(resolve(modules, '../package.json'))
export const packages = {
  vue: 'vue/dist/vue.runtime.esm-browser.prod.js',
  pinia: 'pinia/dist/pinia.esm-browser.prod.js',
  router: 'vue-router/dist/vue-router.esm-browser.prod.js'
}
export const versions = Object.fromEntries(['vue', '@vue/compiler-dom', 'pinia', 'vue-router', 'terser'].map(key =>
  [key, JSON.parse(readFileSync(resolve(modules, key, 'package.json'))).version]))
if (versions.vue !== versions['@vue/compiler-dom'] || !/^3\.\d+\.\d+$/.test(versions.vue)) throw Error('需要匹配的 Vue 3 正式版和编译器')
const prefix = base + '__duel/'
const imports = { vue: './vue.js', pinia: './pinia.js' }

function sources() {
  const { compile } = require('@vue/compiler-dom')
  const result = {}
  for (const [key, template] of Object.entries(templates)) {
    result[key + '.js'] = compile(template, {
      mode: 'module', prefixIdentifiers: true, hoistStatic: true, cacheHandlers: true, isProd: true
    }).code
  }
  for (const file of ['workload', 'trace-view', 'trace-app', 'native-view', 'vue-view', 'verify', 'driver']) {
    result[file + '.js'] = readFileSync(new URL(file + '.js', import.meta.url), 'utf8')
  }
  for (const key of ['vue', 'pinia']) result[key + '.js'] = readFileSync(resolve(modules, packages[key]), 'utf8')
  return result
}

export async function install(page) {
  const files = sources()
  await page.route(prefix + '**', route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1)
    if (Object.hasOwn(files, name)) return route.fulfill({ contentType: 'text/javascript', body: files[name] })
    if (name !== 'index.html') return route.abort()
    return route.fulfill({
      contentType: 'text/html', headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
      body: `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
        <style>*{box-sizing:border-box}body{font:14px/28px Arial,sans-serif;margin:0}
          main{width:960px;height:700px;overflow:auto;overflow-anchor:none}
          main>div{display:grid;grid-template-columns:80px 1fr 160px 100px;height:28px;border-bottom:1px solid #eee}
          [data-current]{background:#dbeafe}.cards>div{grid-template-columns:repeat(9,1fr);font-size:12px}
          .form>div{grid-template-columns:2fr 48px 48px 1fr}input,select{height:24px}
        </style><main></main><script type="importmap">${JSON.stringify({ imports })}</script>
        <script type="module" src="./driver.js"></script>`
    })
  })
}
export async function open(h, engine) {
  await h.page.goto(prefix + 'index.html?' + engine)
  h.check()
  await h.page.waitForFunction(() => !!window.duel, null, { timeout: 7000 })
  await settle(h.page)
}
