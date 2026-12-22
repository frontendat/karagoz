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
 * `./`-prefixed paths. Anchor patterns to `./` when they start with `/` or `./` or contain a slash, and let slash-less
 * ones match at any depth.
 */
export const toSandboxPattern = (pattern: PathPattern) => {
  const negated = pattern.startsWith('!')
  const raw = negated ? pattern.slice(1) : pattern
  const path = normalize(raw)
  const anchored = /^\.?\//.test(raw) || path.replace(/\/$/, '').includes('/')
  return `${negated ? '!' : ''}${anchored ? './' : '**/'}${path}`
}

type PatternKind = 'readonly' | 'hidden' | 'reinstall'
const KINDS: PatternKind[] = ['readonly', 'hidden', 'reinstall']
const emptyPatterns = (): Record<PatternKind, string[]> => ({
  readonly: [],
  hidden: [],
  reinstall: [],
})

/**
 * Keeps the sandbox explorer's pattern lists in sync with the lesson:
 * - `readonly`: the lesson's immutable tier plus the current step's locks
 * - `hidden`: the lesson's `hidden` patterns
 * - `reinstall`: the lesson's `reinstall` patterns
 *
 * Hayali's patterns are appended after the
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
      reinstall: (lesson.reinstall ?? []).map(toSandboxPattern),
    }
  })

  /** Patterns this composable added, so they can be swapped without touching the sandbox's own. */
  let applied: Record<PatternKind, string[]> = emptyPatterns()
  const apply = (next: Record<PatternKind, string[]>) => {
    const added = emptyPatterns()
    options.setOption('explorer', (old) => {
      const merged = { ...old }
      for (const kind of KINDS) {
        const host = (old[kind] ?? []).filter((p) => !applied[kind].includes(p))
        // A pattern the host or the sandbox already has is theirs: leave it be, and do not remove it later.
        added[kind] = next[kind].filter((p) => !host.includes(p))
        merged[kind] = [...host, ...added[kind]]
      }
      return merged
    })
    applied = added
  }
  watch(patterns, apply, { immediate: true })
  // Sandbox options outlive this component; drop our patterns with it.
  onScopeDispose(() => apply(emptyPatterns()))

  return { locks }
}
