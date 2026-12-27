import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { until } from '@vueuse/core'
import { nextTick, shallowReactive } from 'vue'

import { HighlightLines } from '../types'
import {
  addHighlightRange,
  clearHighlightRanges,
} from '../utils/codemirrorHighlight.ts'
import { useSandboxEditorTabs } from './useSandboxEditorTabs.ts'

/**
 * Registry of live CodeMirror `EditorView` instances, keyed by file path, plus methods to
 * highlight and go to lines in those editors. An editor tab can be mounted (and thus registered
 * here) without being the currently focused tab, since `KrgzEditorTabs` keeps all open editors
 * alive and toggles their visibility.
 */
export const useSandboxEditorViews = (
  editorTabs: ReturnType<typeof useSandboxEditorTabs>,
) => {
  const views: Map<string, EditorView> = shallowReactive(new Map())
  // Highlighted ranges requested per path, kept around after a tab closes so they can be
  // re-applied if the same file is opened again.
  const highlighted = new Map<string, HighlightLines[]>()
  // Last line gone to per path, until the learner interacts with that editor.
  const targetLines = new Map<string, number>()

  const lineRange = (
    doc: EditorView['state']['doc'],
    lines: HighlightLines,
  ) => {
    const [start, end] = Array.isArray(lines) ? lines : [lines, lines]
    const clamp = (line: number) => Math.min(Math.max(line, 1), doc.lines)
    return {
      from: doc.line(clamp(start)).from,
      to: doc.line(clamp(end)).to,
    }
  }

  /** Replaces the editor's decorations with the stored ones, so repeated calls never stack. */
  const applyHighlights = (path: string, view: EditorView) => {
    view.dispatch({
      effects: [
        clearHighlightRanges.of(null),
        ...(highlighted.get(path) ?? []).map((lines) =>
          addHighlightRange.of(lineRange(view.state.doc, lines)),
        ),
      ],
    })
  }

  const moveCursor = (view: EditorView, line: number) => {
    const { from } = lineRange(view.state.doc, line)
    view.dispatch({
      selection: EditorSelection.cursor(from),
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    })
  }

  /**
   * Register a file path's `EditorView` instance. Called internally by `KrgzEditor` once
   * CodeMirror is ready. Re-applies any highlights previously requested for this path.
   * @param path
   * @param view
   */
  const registerView = (path: string, view: EditorView) => {
    views.set(path, view)
    applyHighlights(path, view)
  }

  /**
   * Unregister a file path's `EditorView` instance. Called internally by `KrgzEditor` when the
   * editor tab is closed. Previously highlighted lines are retained and restored if the file is
   * opened again.
   * @param path
   */
  const unregisterView = (path: string) => {
    views.delete(path)
    targetLines.delete(path)
  }

  /**
   * Re-apply highlighted lines and the last `goToLine` after file contents replaced the editor's
   * document. Called internally by `KrgzEditor`.
   * @param path
   * @param view
   */
  const handleDocumentLoad = (path: string, view: EditorView) => {
    applyHighlights(path, view)
    const line = targetLines.get(path)
    if (line !== undefined) moveCursor(view, line)
  }

  /**
   * Stop re-applying the last `goToLine` for a file. Called internally by `KrgzEditor` once the
   * learner clicks or types in the editor.
   * @param path
   */
  const forgetTargetLine = (path: string) => {
    targetLines.delete(path)
  }

  const resolveTargetPath = (path?: string, open = true) => {
    if (path) {
      if (open) editorTabs.open(path)
      return path
    }
    return editorTabs.current.value?.id
  }

  const getReadyView = async (path: string) => {
    await until(() => views.has(path)).toBe(true)
    // Let the tab's `v-show` toggle settle before CodeMirror measures the viewport.
    await nextTick()
    return views.get(path)
  }

  /**
   * Highlight one or more lines in an editor. Repeated calls are additive, so multiple disjoint
   * ranges can be highlighted at the same time. If `path` refers to a file that isn't open yet,
   * it is opened and focused first. Highlights are retained and restored if the file is closed
   * and reopened.
   * @param lines a single line number, or a `[from, to]` inclusive range.
   * @param path file path of the editor to highlight in. Defaults to the currently focused tab.
   * @param options `open: false` only stores the range: no tab is opened or focused and the view is not awaited.
   * The range is applied immediately if the view exists, or when the file is opened later.
   */
  const highlightLines = async (
    lines: HighlightLines,
    path?: string,
    options: { open?: boolean } = {},
  ) => {
    const { open = true } = options
    const targetPath = resolveTargetPath(path, open)
    if (!targetPath) return
    highlighted.set(targetPath, [...(highlighted.get(targetPath) ?? []), lines])
    const view = open ? await getReadyView(targetPath) : views.get(targetPath)
    if (view) applyHighlights(targetPath, view)
  }

  /**
   * Go to a line: scroll it into view (centered vertically), place the cursor on it and focus
   * the editor. If `path` refers to a file that isn't open yet, it is opened and focused first.
   * @param line line number to go to.
   * @param path file path of the editor to go to. Defaults to the currently focused tab.
   * @param options `focus: false` moves the cursor and scrolls without taking DOM focus.
   */
  const goToLine = async (
    line: number,
    path?: string,
    options: { focus?: boolean } = {},
  ) => {
    const { focus = true } = options
    const targetPath = resolveTargetPath(path)
    if (!targetPath) return
    const view = await getReadyView(targetPath)
    if (!view) return
    targetLines.set(targetPath, line)
    moveCursor(view, line)
    if (focus) view.focus()
  }

  /**
   * Clear all highlighted lines in one editor, including ones retained for when it's reopened.
   * No-op if `path` isn't currently open.
   * @param path file path of the editor to clear. Defaults to the currently focused tab.
   */
  const clearHighlightedLines = (path?: string) => {
    const targetPath = path ?? editorTabs.current.value?.id
    if (!targetPath) return
    highlighted.delete(targetPath)
    views.get(targetPath)?.dispatch({ effects: clearHighlightRanges.of(null) })
  }

  /**
   * Clear highlighted lines across every open editor, not just one path, including ones retained
   * for when a tab is reopened. Also forgets every pending `goToLine`.
   */
  const clearAllHighlightedLines = () => {
    highlighted.clear()
    targetLines.clear()
    for (const view of views.values()) {
      view.dispatch({ effects: clearHighlightRanges.of(null) })
    }
  }

  return {
    registerView,
    unregisterView,
    handleDocumentLoad,
    forgetTargetLine,
    highlightLines,
    goToLine,
    clearHighlightedLines,
    clearAllHighlightedLines,
  }
}
