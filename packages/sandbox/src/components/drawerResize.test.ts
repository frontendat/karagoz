import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, reactive } from 'vue'
import { createI18n } from 'vue-i18n'

import KrgzSandboxPanelToggles from './KrgzSandboxPanelToggles.vue'

const observers = vi.hoisted(() => [] as (() => void)[])
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useResizeObserver: (_: unknown, cb: () => void) => observers.push(cb),
}))

const TOOLBAR_HEIGHT = 50
let groupHeight = 0
const flush = () => new Promise((resolve) => setTimeout(resolve, 20))

async function setGroupHeight(height: number) {
  groupHeight = height
  observers.forEach((cb) => cb())
  await flush()
}

async function mount() {
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(
    function (this: Element) {
      return this.querySelector('[data-panel-group]')
        ? groupHeight
        : TOOLBAR_HEIGHT
    },
  )
  const props = reactive({
    availablePanels: ['code', 'terminal'] as const,
    shownPanels: ['code'] as string[],
  })
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp({
    render: () => h(KrgzSandboxPanelToggles, props as never),
  })
  app.use(createI18n({ legacy: false, missingWarn: false }))
  app.mount(host)
  await flush()
  const drawerSize = () =>
    Number(
      [...host.querySelectorAll('[data-panel]')]
        .at(-1)!
        .getAttribute('data-panel-size'),
    )
  return { app, props, drawerSize }
}

afterEach(() => {
  vi.restoreAllMocks()
  observers.length = 0
  document.body.innerHTML = ''
})

describe('collapsed drawer when the container height changes', () => {
  it.each([
    [200, 800],
    [800, 200],
    [400, 500],
    [500, 400],
  ])('still hugs the toolbar going from %ipx to %ipx', async (from, to) => {
    const { app, drawerSize } = await mount()
    await setGroupHeight(from)
    await setGroupHeight(to)
    expect(drawerSize()).toBeCloseTo((TOOLBAR_HEIGHT / to) * 100, 0)
    app.unmount()
  })

  it('can still be opened afterwards', async () => {
    const { app, props, drawerSize } = await mount()
    await setGroupHeight(200)
    await setGroupHeight(800)
    props.shownPanels = ['code', 'terminal']
    await flush()
    expect(drawerSize()).toBeGreaterThanOrEqual(20)
    app.unmount()
  })
})
