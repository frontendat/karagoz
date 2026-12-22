import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import type { Lesson, PackageManager } from '../types'
import { usePackageManager } from './usePackageManager'

const lessonOf = (packageManager?: PackageManager): Lesson => ({
  chapters: [],
  ...(packageManager && { packageManager }),
})

const setup = (initial?: PackageManager, host: PackageManager = 'npm') => {
  const lesson = ref(lessonOf(initial))
  let current = host
  const calls: PackageManager[] = []
  const setPackageManager = (pm: PackageManager) => {
    calls.push(pm)
    current = pm
  }
  const scope = effectScope()
  scope.run(() =>
    usePackageManager({
      lesson: () => lesson.value,
      current: () => current,
      setPackageManager,
    }),
  )
  /** The host changing the sandbox's package manager on its own. */
  const hostSets = (pm: PackageManager) => (current = pm)
  return { lesson, calls, scope, current: () => current, hostSets }
}

describe('usePackageManager', () => {
  it('leaves the host setting untouched when the lesson declares none', () => {
    const { calls, current } = setup(undefined, 'yarn')
    expect(calls).toEqual([])
    expect(current()).toBe('yarn')
  })

  it('applies the lesson package manager immediately', () => {
    const { current } = setup('pnpm')
    expect(current()).toBe('pnpm')
  })

  it('restores the host setting on dispose', () => {
    const { scope, current } = setup('pnpm', 'yarn')
    scope.stop()
    expect(current()).toBe('yarn')
  })

  it('restores the host setting, not an earlier lesson value, after several changes', async () => {
    const { lesson, scope, current } = setup('pnpm', 'npm')
    lesson.value = lessonOf('yarn')
    await nextTick()
    expect(current()).toBe('yarn')
    scope.stop()
    expect(current()).toBe('npm')
  })

  it('restores the host setting when the swapped-in lesson declares none', async () => {
    const { lesson, current } = setup('pnpm', 'npm')
    lesson.value = lessonOf()
    await nextTick()
    expect(current()).toBe('npm')
  })

  it('does nothing on dispose when it never applied anything', () => {
    const { scope, calls } = setup(undefined)
    scope.stop()
    expect(calls).toEqual([])
  })
  it('does not overwrite a package manager the host chose after the lesson applied its own', () => {
    const { scope, current, hostSets } = setup('pnpm', 'npm')
    hostSets('yarn')
    scope.stop()
    expect(current()).toBe('yarn')
  })
})
