<script setup lang="ts">
import {
  ConfigProvider,
  SplitterGroup,
  type SplitterGroupEmits,
  type SplitterGroupProps,
  useForwardPropsEmits,
} from 'radix-vue'
import { computed, h, type FunctionalComponent, type HTMLAttributes } from 'vue'

import { cn } from '@/utils'

const props = defineProps<
  SplitterGroupProps & {
    class?: HTMLAttributes['class']
    /** Text direction; falls back to an ancestor `ConfigProvider`, then `ltr`. */
    dir?: string
  }
>()
const emits = defineEmits<SplitterGroupEmits>()

const delegatedProps = computed(() => {
  const { class: _, dir: __, ...delegated } = props
  return delegated
})

const forwarded = useForwardPropsEmits(delegatedProps, emits)
// radix-vue's splitter only flips drag and keyboard deltas for RTL when the
// direction comes from a ConfigProvider, so provide one for standalone use.
// Without `dir`, skip it so an ancestor ConfigProvider (e.g. Docs) still applies.
const DirProvider: FunctionalComponent<{ dir?: string }> = (p, { slots }) =>
  p.dir
    ? h(ConfigProvider, { dir: p.dir as 'ltr' | 'rtl' }, slots)
    : slots.default?.()
DirProvider.props = ['dir']
// todo remove temporary compilation fix
const direction = computed((): any => {
  return forwarded.value?.direction ?? 'horizontal'
})
</script>

<template>
  <DirProvider :dir="props.dir">
    <SplitterGroup
      v-bind="forwarded"
      :direction="direction"
      :class="
        cn(
          'flex h-full w-full data-[panel-group-direction=vertical]:flex-col',
          props.class,
        )
      "
    >
      <slot />
    </SplitterGroup>
  </DirProvider>
</template>
