import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@karagoz/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, h, nextTick } from 'vue'

/** Mounts a two-panel side-by-side group and returns the first panel's size after one ArrowRight. */
async function firstPanelSizeAfterArrowRight(dir?: 'ltr' | 'rtl') {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp({
    render: () =>
      h(ResizablePanelGroup, { direction: 'horizontal', dir }, () => [
        h(ResizablePanel, { defaultSize: 50 }, () => 'a'),
        h(ResizableHandle),
        h(ResizablePanel, { defaultSize: 50 }, () => 'b'),
      ]),
  })
  app.mount(host)
  await nextTick()
  const handle = host.querySelector('[data-resize-handle]') as HTMLElement
  handle.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
  )
  await nextTick()
  const size = Number(
    host.querySelector('[data-panel]')!.getAttribute('data-panel-size'),
  )
  app.unmount()
  host.remove()
  return size
}

describe('ResizablePanelGroup text direction', () => {
  it('still renders panels when no dir is given', async () => {
    expect(await firstPanelSizeAfterArrowRight(undefined)).toBeGreaterThan(50)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('ArrowRight grows the first panel in LTR', async () => {
    expect(await firstPanelSizeAfterArrowRight('ltr')).toBeGreaterThan(50)
  })

  it('ArrowRight shrinks the first panel in RTL, so the divider moves right', async () => {
    expect(await firstPanelSizeAfterArrowRight('rtl')).toBeLessThan(50)
  })
})
