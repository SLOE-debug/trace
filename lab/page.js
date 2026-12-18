import { html, mount } from '../trace.js'
import { router } from '../plugins/router.js'
import { optimistic } from './optimistic.js'
import { storage } from './storage.js'
import { editors, isolation } from './editors.js'
import { bindings } from './bindings.js'

export const unmount = mount(document.querySelector('#examples'), () => {
  const { route } = router({ name: 'route' })
  return html`${optimistic()}${storage(route)}${editors()}${isolation()}${bindings()}`
})
