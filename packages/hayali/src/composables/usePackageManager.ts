import { onScopeDispose, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'

import type { Lesson, PackageManager } from '../types'

/**
 * Applies the lesson's `packageManager` to the sandbox, and puts the host's setting back when the lesson declares none
 * or the component goes away: the sandbox state outlives the component. Without a `packageManager` the host's setting
 * is never touched. A change only rewrites the sandbox's commands; it does not start a new bootstrap.
 * @param options.lesson
 * @param options.current the package manager the sandbox is using now (`useSandbox().options.process.packageManager`)
 * @param options.setPackageManager `useSandbox().setPackageManager`
 */
export const usePackageManager = (options: {
  lesson: MaybeRefOrGetter<Lesson>
  current: () => PackageManager
  setPackageManager: (pm: PackageManager) => void
}) => {
  /** What the host had before the lesson changed it; set only while the lesson's value is applied. */
  let hostValue: PackageManager | undefined
  /** What the lesson set; if the host has changed it since, the host's choice wins. */
  let applied: PackageManager | undefined

  const restore = () => {
    if (hostValue !== undefined && options.current() === applied)
      options.setPackageManager(hostValue)
    hostValue = undefined
    applied = undefined
  }

  watch(
    () => toValue(options.lesson).packageManager,
    (pm) => {
      if (pm === undefined) return restore()
      hostValue ??= options.current()
      options.setPackageManager(pm)
      applied = pm
    },
    { immediate: true },
  )
  onScopeDispose(restore)
}
