<script setup lang="ts">
import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { EditorState, Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { IFSWatcher } from '@webcontainer/api'
import { computedAsync, useDark, useDebounceFn } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { Codemirror } from 'vue-codemirror'

import { useSandbox } from '../composables'
import { codemirrorDefaultTheme } from '../utils/codemirror.ts'
import { highlightExtension } from '../utils/codemirrorHighlight.ts'

/**
 * Renders CodeMirror to edit the currently focused file in the editor tabs.
 */
defineOptions({})

const props = defineProps<{
  /**
   * Disable editor and prevent editing. Used for readonly files.
   */
  disabled?: boolean
  /**
   * Path of the file being edited.
   */
  path?: string
}>()

const emit = defineEmits<{
  /**
   * When the editor cannot read the file contents (e.g. file does not exist or has been deleted)
   * a close event is emitted to close the editor tab.
   * @param {string} path file path to close
   */
  (e: 'close', path: string): void
}>()

const sandbox = useSandbox()
const contents = ref<string | null>(null)
const isDark = useDark()

watch(
  () => (sandbox.container.value ? props.path : undefined),
  async (path, _, onCleanup) => {
    if (path === undefined) return // Also ensures that container instance exists.
    // Registered before the first `await`, so it cannot miss a path change or unmount.
    let stale = false
    let watcher: IFSWatcher | undefined
    onCleanup(() => {
      stale = true
      watcher?.close()
    })
    const container = sandbox.container.value!
    contents.value = path
      ? await container.fs.readFile(path, 'utf-8').catch(() => {
          emit('close', path)
          return ''
        })
      : ''
    if (stale) return
    watcher = container.fs.watch(path, async (event) => {
      if (event !== 'change') return
      const newContents = await container.fs.readFile(path, 'utf-8')
      if (newContents !== contents.value) {
        contents.value = newContents
      }
    })
  },
  { immediate: true },
)

const onInput = useDebounceFn((value: string) => {
  if (!props.path) return
  sandbox.container.value?.fs.writeFile(props.path, value, 'utf-8')
}, 300)

const langPack = computedAsync(() =>
  props.path
    ? LanguageDescription.matchFilename(languages, props.path)?.load()
    : undefined,
)

const themeKey = computed(() => (isDark.value ? 'dark' : 'light'))

const theme = computed(
  () =>
    sandbox.options.editor.theme?.[themeKey.value]?.() ??
    codemirrorDefaultTheme[themeKey.value],
)

// Tells file contents loaded into the editor apart from the learner's own edits.
const trackDocument = [
  EditorView.updateListener.of(({ docChanged, state, view }) => {
    if (!docChanged || !props.path || contents.value === null) return
    if (state.doc.eq(state.toText(contents.value)))
      sandbox.editorViews.handleDocumentLoad(props.path, view)
    else sandbox.editorViews.forgetTargetLine(props.path)
  }),
  EditorView.domEventHandlers({
    mousedown: () => {
      if (props.path) sandbox.editorViews.forgetTargetLine(props.path)
    },
    keydown: () => {
      if (props.path) sandbox.editorViews.forgetTargetLine(props.path)
    },
  }),
]

const extensions = computed(() =>
  [langPack.value, ...theme.value, ...highlightExtension, trackDocument].filter(
    (ext): ext is Extension => !!ext,
  ),
)

// Codemirror EditorView instance ref
const view = shallowRef<EditorView>()
const handleReady = ({
  view: editorView,
}: {
  view: EditorView
  state: EditorState
  container: HTMLDivElement
}) => {
  view.value = editorView
  if (props.path) sandbox.editorViews.registerView(props.path, editorView)
}

onBeforeUnmount(() => {
  if (props.path) sandbox.editorViews.unregisterView(props.path)
})
</script>

<template>
  <div class="h-full overflow-auto text-[13px] w-full">
    <Codemirror
      v-if="contents !== null"
      :model-value="contents"
      :disabled="disabled"
      placeholder="Code goes here..."
      :style="{ height: '100%' }"
      :autofocus="true"
      :indent-with-tab="true"
      :tab-size="2"
      :extensions="extensions"
      @ready="handleReady"
      @change="onInput"
    />
  </div>
</template>
