# @karagoz/hayali

## 1.2.2

### Patch Changes

- Keep highlighted lines and `goToLine` when the editor loads new file contents, such as on a lesson step change. Also close the editor's file watcher when its tab closes.
- Updated dependencies
  - @karagoz/sandbox@1.2.2
  - @karagoz/shared@1.2.2

## 1.2.1

### Patch Changes

- Updated dependencies
  - @karagoz/sandbox@1.2.1
  - @karagoz/shared@1.2.1

## 1.2.0

### Minor Changes

- Add lesson-wide hidden, reinstall and packageManager to Hayali lessons, skip no-op writes on step reset, and hide the solve button and remove the redundant

### Patch Changes

- Updated dependencies
  - @karagoz/sandbox@1.2.0
  - @karagoz/shared@1.2.0

## 1.1.1

### Patch Changes

- Fix for resizing resizable panel groups in RTL.
- Updated dependencies
  - @karagoz/sandbox@1.1.1
  - @karagoz/shared@1.1.1

## 1.1.0

### Minor Changes

- Export `validateLesson` and the `LessonIssue` / `LessonIssueRule` types from the Vue-free `@karagoz/hayali/parse` entry, so a Node script can parse and check lessons without Vue, vue-i18n, radix-vue or `@karagoz/sandbox`. The API reference now covers the `./parse` entry.

### Patch Changes

- @karagoz/sandbox@1.1.0
  - @karagoz/shared@1.1.0

## 1.0.0

### Major Changes

- Expansion of automated testing for first major release.

### Patch Changes

- Updated dependencies
  - @karagoz/sandbox@1.0.0
  - @karagoz/shared@1.0.0

## 0.6.1

### Patch Changes

- Add README.md to @karagoz/hayali
- Updated dependencies
  - @karagoz/sandbox@0.6.1
  - @karagoz/shared@0.6.1

## 0.6.0

#### @karagoz/hayali (new)

- **KrgzHayali lesson player:** desktop and mobile layouts, chapter-scoped step list, TOC dropdown, per-step file locks, sandbox slot, SSR-safe first paint, and Tailwind-free `lib.css`.
- **Lesson authoring:** callouts, editor and step-entry directives, preview redirect, `validateLesson` schema, `krgz` lang pack, and multi-range highlights. An unknown position falls back to the first
  step.
- **Markdown lesson format:** parses chapters, steps and files, compiles `file=` fences, and supports `krgz-lesson` and `krgz-step` blocks, `from=` references, files carried over from earlier steps, and `src=`
  with `resolveSrc`. The demo lesson round-trips through the parser, and ADR and glossary entries are added.

#### @karagoz/sandbox

- **Hayali additions:** preview navigation and preview-frame support.
- Fixed preview navigation races (before the frame exists, during `reload()`, and with the `src` binding) and fixed boot and container teardown.

#### @karagoz/shared

- Alert components moved here.

#### @karagoz/docs

- Hayali docs (en, de, ar): API reference, handbook, and a live demo on the intro page with an RTL toggle.
- The demo step deep-links via `?step` (hydration-safe). Demos take turns so the sandbox keeps working across pages.
- Fixed the reset dialog, preview reload, container teardown, and mobile nav.

#### Removed

- @karagoz/puppeteer.
