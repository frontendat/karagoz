import type { SandboxOptions } from '@karagoz/sandbox'
import ignore from 'ignore'
import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import type { Lesson, Position } from '../types'
import {
  type SetExplorerOption,
  toSandboxPattern,
  useExplorerPatterns,
} from './useExplorerPatterns'

const lesson: Lesson = {
  immutable: ['package.json'],
  chapters: [
    {
      id: 'c1',
      title: 'One',
      steps: [
        { id: 's1', title: 'A', body: '', locks: ['server.js'] },
        { id: 's2', title: 'B', body: '', locks: ['public/*.css'] },
        { id: 's3', title: 'C', body: '' },
      ],
    },
    {
      id: 'c2',
      title: 'Two',
      // Same step id as in c1, different locks: scoped per step, not per id.
      steps: [{ id: 's1', title: 'D', body: '', locks: ['src/**'] }],
    },
  ],
}

const setup = (initial: Position, lessonOverride: Lesson = lesson) => {
  const explorer = ref<SandboxOptions['explorer']>({
    hidden: ['./node_modules/*'],
    readonly: ['*/node_modules'],
    reinstall: ['./package.json'],
  })
  const setOption: SetExplorerOption = (key, setter) => {
    expect(key).toBe('explorer')
    explorer.value = setter(explorer.value)
  }
  const position = ref(initial)
  const scope = effectScope()
  const { locks } = scope.run(() =>
    useExplorerPatterns({
      lesson: () => lessonOverride,
      position,
      setOption,
    }),
  )!
  const readonly = (path: string) =>
    ignore({ allowRelativePaths: true })
      .add(explorer.value.readonly ?? [])
      .ignores(path)
  const hidden = (path: string) =>
    ignore({ allowRelativePaths: true })
      .add(explorer.value.hidden ?? [])
      .ignores(path)
  const reinstall = (path: string) =>
    ignore({ allowRelativePaths: true })
      .add(explorer.value.reinstall ?? [])
      .ignores(path)
  return { explorer, position, locks, readonly, hidden, reinstall, scope }
}

describe('toSandboxPattern', () => {
  it.each([
    ['server.js', '**/server.js'],
    ['node_modules/', '**/node_modules/'],
    ['public/*.css', './public/*.css'],
    ['/public/a.css', './public/a.css'],
    ['./src/**', './src/**'],
    ['!keep.js', '!**/keep.js'],
    // A leading slash or `./` anchors even a top-level file to the project root.
    ['/server.js', './server.js'],
    ['./server.js', './server.js'],
    ['!/server.js', '!./server.js'],
  ])('%s → %s', (input, output) => {
    expect(toSandboxPattern(input)).toBe(output)
  })
})

describe('useExplorerPatterns', () => {
  it('exposes the current step locks', () => {
    const { locks } = setup({ chapterId: 'c1', stepId: 's1' })
    expect(locks.value).toEqual(['server.js'])
  })

  it('marks current step locks and immutable paths readonly, keeping sandbox defaults', () => {
    const { readonly, explorer } = setup({ chapterId: 'c1', stepId: 's1' })
    expect(readonly('./server.js')).toBe(true)
    expect(readonly('./package.json')).toBe(true)
    expect(readonly('./node_modules')).toBe(true)
    expect(readonly('./public/style.css')).toBe(false)
    expect(explorer.value.hidden).toEqual(['./node_modules/*'])
    expect(explorer.value.reinstall).toEqual(['./package.json'])
  })

  it('swaps locks reactively on step change', async () => {
    const { readonly, position, locks } = setup({
      chapterId: 'c1',
      stepId: 's1',
    })
    position.value = { chapterId: 'c1', stepId: 's2' }
    await nextTick()
    expect(locks.value).toEqual(['public/*.css'])
    expect(readonly('./server.js')).toBe(false)
    expect(readonly('./public/style.css')).toBe(true)
    expect(readonly('./node_modules')).toBe(true)

    position.value = { chapterId: 'c1', stepId: 's3' }
    await nextTick()
    expect(locks.value).toEqual([])
    expect(readonly('./public/style.css')).toBe(false)
    expect(readonly('./package.json')).toBe(true)
  })

  it('scopes locks to the step within its chapter', async () => {
    const { readonly, position } = setup({ chapterId: 'c1', stepId: 's1' })
    position.value = { chapterId: 'c2', stepId: 's1' }
    await nextTick()
    expect(readonly('./server.js')).toBe(false)
    expect(readonly('./src/main.js')).toBe(true)
  })

  it('removes its patterns on dispose, keeping sandbox defaults', () => {
    const { explorer, scope } = setup({ chapterId: 'c1', stepId: 's1' })
    scope.stop()
    expect(explorer.value.readonly).toEqual(['*/node_modules'])
  })

  describe('hidden', () => {
    const withHidden = (hidden: string[]): Lesson => ({ ...lesson, hidden })
    const s1: Position = { chapterId: 'c1', stepId: 's1' }

    it('hides lesson patterns on top of the sandbox defaults, at any depth', () => {
      const { hidden, explorer } = setup(s1, withHidden(['vite.config.js']))
      expect(hidden('./vite.config.js')).toBe(true)
      expect(hidden('./src/vite.config.js')).toBe(true)
      expect(hidden('./node_modules/express')).toBe(true)
      expect(hidden('./index.html')).toBe(false)
      expect(explorer.value.hidden?.[0]).toBe('./node_modules/*')
    })

    it('anchors patterns that contain a slash to the project root', () => {
      const { hidden } = setup(s1, withHidden(['config/*.json']))
      expect(hidden('./config/a.json')).toBe(true)
      expect(hidden('./src/config/a.json')).toBe(false)
    })

    it('lets a negated pattern opt back in to a sandbox default', () => {
      // The sandbox hides `./node_modules/*`; a negation has to match that rule's shape, not the bare directory.
      const { hidden } = setup(s1, withHidden(['!node_modules/*']))
      expect(hidden('./node_modules/express')).toBe(false)
    })

    it('does not re-show a default with a negation of the bare directory name', () => {
      const { hidden } = setup(s1, withHidden(['!node_modules']))
      expect(hidden('./node_modules/express')).toBe(true)
    })

    it('is the same on every step: a step cannot change it', async () => {
      const { hidden, position } = setup(s1, withHidden(['vite.config.js']))
      position.value = { chapterId: 'c1', stepId: 's2' }
      await nextTick()
      expect(hidden('./vite.config.js')).toBe(true)
    })

    it('touches neither readonly nor reinstall', () => {
      const { explorer } = setup(s1, withHidden(['vite.config.js']))
      expect(explorer.value.reinstall).toEqual(['./package.json'])
      expect(explorer.value.readonly).toContain('*/node_modules')
    })

    it('re-applies when the lesson is swapped for one with other patterns', async () => {
      const current = ref(withHidden(['a.js']))
      const explorer = ref<SandboxOptions['explorer']>({
        hidden: ['./node_modules/*'],
      })
      const scope = effectScope()
      scope.run(() =>
        useExplorerPatterns({
          lesson: () => current.value,
          position: ref(s1),
          setOption: (_k, setter) => {
            explorer.value = setter(explorer.value)
          },
        }),
      )
      current.value = withHidden(['b.js'])
      await nextTick()
      expect(explorer.value.hidden).toEqual(['./node_modules/*', '**/b.js'])
    })

    it('removes its patterns on dispose, keeping sandbox defaults', () => {
      const { explorer, scope } = setup(s1, withHidden(['vite.config.js']))
      scope.stop()
      expect(explorer.value.hidden).toEqual(['./node_modules/*'])
    })

    it('leaves patterns the host set itself alone', () => {
      const explorer = ref<SandboxOptions['explorer']>({
        hidden: ['./node_modules/*', 'host-secret.txt'],
      })
      const scope = effectScope()
      scope.run(() =>
        useExplorerPatterns({
          lesson: () => withHidden(['a.js']),
          position: ref(s1),
          setOption: (_k, setter) => {
            explorer.value = setter(explorer.value)
          },
        }),
      )
      scope.stop()
      expect(explorer.value.hidden).toEqual([
        './node_modules/*',
        'host-secret.txt',
      ])
    })
  })

  describe('reinstall', () => {
    const withReinstall = (reinstall: string[]): Lesson => ({
      ...lesson,
      reinstall,
    })
    const s1: Position = { chapterId: 'c1', stepId: 's1' }

    it('adds lesson patterns to the sandbox default, at any depth', () => {
      const { reinstall, explorer } = setup(s1, withReinstall(['.env']))
      expect(reinstall('./package.json')).toBe(true)
      expect(reinstall('./.env')).toBe(true)
      expect(reinstall('./app/.env')).toBe(true)
      expect(reinstall('./index.js')).toBe(false)
      expect(explorer.value.reinstall?.[0]).toBe('./package.json')
    })

    it('anchors a leading-slash pattern to the project root', () => {
      const { reinstall } = setup(s1, withReinstall(['/vite.config.js']))
      expect(reinstall('./vite.config.js')).toBe(true)
      expect(reinstall('./app/vite.config.js')).toBe(false)
    })

    it('lets a negation remove the default', () => {
      const { reinstall } = setup(s1, withReinstall(['!/package.json']))
      expect(reinstall('./package.json')).toBe(false)
    })

    it('is the same on every step, and touches neither hidden nor readonly', async () => {
      const { reinstall, explorer, position } = setup(
        s1,
        withReinstall(['.env']),
      )
      position.value = { chapterId: 'c1', stepId: 's2' }
      await nextTick()
      expect(reinstall('./.env')).toBe(true)
      expect(explorer.value.hidden).toEqual(['./node_modules/*'])
    })

    it('removes its patterns on dispose, keeping the sandbox default', () => {
      const { explorer, scope } = setup(s1, withReinstall(['.env']))
      scope.stop()
      expect(explorer.value.reinstall).toEqual(['./package.json'])
    })
  })
  describe('patterns the sandbox already has', () => {
    const s1: Position = { chapterId: 'c1', stepId: 's1' }
    const sameAsDefault: Lesson = { ...lesson, hidden: ['node_modules/*'] }

    it('does not duplicate a default and keeps it when the component goes away', () => {
      const { explorer, scope } = setup(s1, sameAsDefault)
      expect(explorer.value.hidden).toEqual(['./node_modules/*'])
      scope.stop()
      expect(explorer.value.hidden).toEqual(['./node_modules/*'])
    })

    it('keeps the default when the lesson swaps to other patterns', async () => {
      const current = ref<Lesson>(sameAsDefault)
      const explorer = ref<SandboxOptions['explorer']>({
        hidden: ['./node_modules/*'],
      })
      effectScope().run(() =>
        useExplorerPatterns({
          lesson: () => current.value,
          position: ref(s1),
          setOption: (_k, setter) => {
            explorer.value = setter(explorer.value)
          },
        }),
      )
      current.value = { ...lesson, hidden: ['b.js'] }
      await nextTick()
      expect(explorer.value.hidden).toEqual(['./node_modules/*', '**/b.js'])
    })
  })
})
