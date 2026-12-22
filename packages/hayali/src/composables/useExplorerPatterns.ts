import type { SandboxOptions } from '@karagoz/sandbox'
import { computed, onScopeDispose, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'

import { findStep, normalize } from '../lesson'
import type { Lesson, PathPattern, Position } from '../types'

type ExplorerOptions = SandboxOptions['explorer']

/** The slice of `useSandbox().setOption` this composable needs; injectable for tests. */
export type SetExplorerOption = (
  key: 'explorer',
  setter: (old: ExplorerOptions) => ExplorerOptions,
) => void

/**
 * Lesson patterns are gitignore-style and relative to the project root, while the sandbox explorer matches
 * `./`-prefixed paths. Anchor patterns containing a slash to `./` and let slash-less ones match at any depth.
 */
export const toSandboxPattern = (pattern: PathPattern) => {
  const negated = pattern.startsWith('!')
  const path = normalize(negated ? pattern.slice(1) : pattern)
  const anchored = path.replace(/\/$/, '').includes('/')
  return `${negated ? '!' : ''}${anchored ? './' : '**/'}${path}`
}

type PatternKind = 'readonly' | 'hidden'
const KINDS: PatternKind[] = ['readonly', 'hidden']

/**
 * Keeps the sandbox explorer's pattern lists in sync with the lesson: `readonly` from the lesson's immutable tier plus
 * the current step's locks, and `hidden` from the lesson's `hidden` patterns. Hayali's patterns are appended after the
 * sandbox defaults and anything the host set, so a leading `!` opts back in to a default. Readonly is UI-only: it never
 * blocks `container.fs` writes, so locked files still count as dirty.
 * @param options.lesson
 * @param options.position current step
 * @param options.setOption `useSandbox().setOption`
 * @returns `locks`, the current step's lock patterns
 */
export const useExplorerPatterns = (options: {
  lesson: MaybeRefOrGetter<Lesson>
  position: MaybeRefOrGetter<Position>
  setOption: SetExplorerOption
}) => {
  const locks = computed<PathPattern[]>(
    () =>
      findStep(toValue(options.lesson), toValue(options.position))?.locks ?? [],
  )

  const patterns = computed<Record<PatternKind, string[]>>(() => {
    const lesson = toValue(options.lesson)
    return {
      readonly: [...(lesson.immutable ?? []), ...locks.value].map(
        toSandboxPattern,
      ),
      hidden: (lesson.hidden ?? []).map(toSandboxPattern),
    }
  })

  /** Patterns this composable added, so they can be swapped without touching the sandbox's own. */
  let applied: Record<PatternKind, string[]> = { readonly: [], hidden: [] }
  const apply = (next: Record<PatternKind, string[]>) => {
    options.setOption('explorer', (old) => {
      const merged = { ...old }
      for (const kind of KINDS)
        merged[kind] = [
          ...(old[kind] ?? []).filter((p) => !applied[kind].includes(p)),
          ...next[kind],
        ]
      return merged
    })
    applied = next
  }
  watch(patterns, apply, { immediate: true })
  // Sandbox options outlive this component; drop our patterns with it.
  onScopeDispose(() => apply({ readonly: [], hidden: [] }))

  return { locks }
}
