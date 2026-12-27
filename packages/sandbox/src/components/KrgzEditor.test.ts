import { highlightField } from '../utils/codemirrorHighlight.ts'
import { EditorView } from '@codemirror/view'
import type { WebContainer } from '@webcontainer/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'

import { useSandbox } from '../composables'
import { provideWebContainer } from '../utils/WebContainer.ts'
import KrgzEditor from './KrgzEditor.vue'

const PATH = './style.css'
const lines = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`).join('\n')

/** In-memory `fs` whose watch events arrive asynchronously after writes. */
const fakeContainer = (initial: string) => {
  const files = new Map([[PATH, initial]])
  const watchers = new Set<{ path: string; cb: (event: string) => void }>()
  const fs = {
    readFile: async (path: string) => files.get(path)!,
    writeFile: async (path: string, value: string) => {
      files.set(path, value)
      setTimeout(() => {
        for (const w of watchers) if (w.path === path) w.cb('change')
      })
    },
    watch: (path: string, cb: (event: string) => void) => {
      const watcher = { path, cb }
      watchers.add(watcher)
      return { close: () => watchers.delete(watcher) }
    },
  }
  return { fs, watchers, on: () => {} }
}

// jsdom has no layout; CodeMirror measures text when scrolling to a line.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList

let cleanup: (() => void) | undefined
afterEach(() => cleanup?.())

const mountEditor = async (initial: string) => {
  const container = fakeContainer(initial)
  let sandbox!: ReturnType<typeof useSandbox>
  const Child = defineComponent(() => {
    sandbox = useSandbox()
    return () => h(KrgzEditor, { path: PATH })
  })
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp(
    defineComponent(() => {
      provideWebContainer(Promise.resolve(container as unknown as WebContainer))
      return () => h(Child)
    }),
  )
  app.mount(host)
  let mounted = true
  const unmount = () => {
    if (!mounted) return
    mounted = false
    app.unmount()
    host.remove()
  }
  cleanup = unmount

  const view = await vi.waitFor(() => {
    const dom = host.querySelector<HTMLElement>('.cm-editor')
    expect(dom).not.toBeNull()
    return EditorView.findFromDOM(dom!)!
  })

  /** Write through the container and wait until the editor shows the result. */
  const write = async (value: string) => {
    await container.fs.writeFile(PATH, value)
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe(value))
  }

  const highlighted = () => {
    const found: number[] = []
    view.state
      .field(highlightField)
      .between(0, view.state.doc.length, (from) => {
        found.push(view.state.doc.lineAt(from).number)
      })
    return found
  }
  const cursorLine = () =>
    view.state.doc.lineAt(view.state.selection.main.head).number

  return {
    container,
    views: sandbox.editorViews,
    view,
    write,
    highlighted,
    cursorLine,
    unmount,
  }
}

describe('KrgzEditor', () => {
  describe('highlights across a file change', () => {
    it('applies the requested lines to a longer new document', async () => {
      const t = await mountEditor(lines(4, 'old'))
      await t.views.highlightLines([5, 7], PATH, { open: false })

      await t.write(lines(8, 'new'))

      expect(t.highlighted()).toEqual([5, 6, 7])
    })

    it('does not duplicate decorations over repeated changes', async () => {
      const t = await mountEditor(lines(8, 'a'))
      await t.views.highlightLines([2, 3], PATH, { open: false })

      await t.write(lines(8, 'b'))
      await t.write(lines(8, 'c'))

      expect(t.highlighted()).toEqual([2, 3])
    })

    it('applies to a new document with CRLF line endings', async () => {
      const t = await mountEditor(lines(2, 'old'))
      await t.views.highlightLines(4, PATH, { open: false })

      await t.container.fs.writeFile(PATH, 'a\r\nb\r\nc\r\nd')
      await vi.waitFor(() => expect(t.view.state.doc.lines).toBe(4))

      expect(t.highlighted()).toEqual([4])
    })

    it.each(['clearHighlightedLines', 'clearAllHighlightedLines'] as const)(
      'does not bring back highlights removed by %s',
      async (clear) => {
        const t = await mountEditor(lines(4, 'old'))
        await t.views.highlightLines(2, PATH, { open: false })
        t.views[clear](PATH)

        await t.write(lines(8, 'new'))

        expect(t.highlighted()).toEqual([])
      },
    )

    it('does not bring back highlights cleared while waiting for the view', async () => {
      const t = await mountEditor(lines(4, 'old'))

      const pending = t.views.highlightLines(2, PATH)
      t.views.clearAllHighlightedLines()
      await pending

      expect(t.highlighted()).toEqual([])
    })

    it('leaves highlights attached to their text while the learner types', async () => {
      const t = await mountEditor(lines(4, 'old'))
      await t.views.highlightLines(2, PATH, { open: false })

      t.view.dispatch({
        changes: { from: 0, insert: 'typed\n' },
        userEvent: 'input.type',
      })

      expect(t.highlighted()).toEqual([3])
    })
  })

  describe('goToLine across a file change', () => {
    it('moves to the requested line of the new document', async () => {
      const t = await mountEditor(lines(4, 'old'))
      await t.views.goToLine(7, PATH, { focus: false })

      await t.write(lines(8, 'new'))

      expect(t.cursorLine()).toBe(7)
    })

    it.each(['mousedown', 'keydown'])(
      'forgets the line once the learner interacts (%s)',
      async (type) => {
        const t = await mountEditor(lines(8, 'old'))
        await t.views.goToLine(7, PATH, { focus: false })
        const Event = type === 'keydown' ? KeyboardEvent : MouseEvent
        t.view.contentDOM.dispatchEvent(new Event(type, { bubbles: true }))

        await t.write(lines(8, 'new'))

        expect(t.cursorLine()).not.toBe(7)
      },
    )

    it('forgets the line when all highlights are cleared, as on a step change', async () => {
      const t = await mountEditor(lines(8, 'old'))
      await t.views.goToLine(7, PATH, { focus: false })
      t.views.clearAllHighlightedLines()

      await t.write(lines(8, 'new'))

      expect(t.cursorLine()).not.toBe(7)
    })
  })

  it('closes its file watcher when unmounted', async () => {
    const t = await mountEditor(lines(4, 'old'))
    await vi.waitFor(() => expect(t.container.watchers.size).toBe(1))

    t.unmount()

    expect(t.container.watchers.size).toBe(0)
  })
})
