import { mount } from '../trace.js'
import { siteNav } from './site-nav.js'

const host = document.querySelector('[data-navigation]')
mount(host, () => siteNav(host.dataset.navigation, host.dataset.root))
