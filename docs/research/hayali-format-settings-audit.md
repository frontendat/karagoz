# Audit: sandbox and component settings a Hayali lesson cannot express

Resolves issue #185 (child of wayfinder map #184). Primary sources only: the repo's own code at `34d8e3b` (`main`).
Paths are relative to the repo root.

## Method

Inventoried every configurable surface below the lesson, then checked what Hayali reads, sets or forwards.

- `SandboxOptions`: `packages/sandbox/src/types/Sandbox.ts`, defaults in `packages/sandbox/src/composables/useSandbox.ts`.
- `useSandbox()` return value: `useSandbox.ts`, `useSandboxEditorTabs.ts`, `useSandboxProcessTabs.ts`, `useSandboxExplorer.ts`.
- Component props, models, slots: `packages/sandbox/src/components/*.vue`.
- Hayali: `packages/hayali/src/types.ts` (`Lesson`, `Step`), `parse/blocks.ts` (`readLessonBlock`), `components/KrgzHayali.vue`, `composables/useStepLocks.ts`, `useStepEntry.ts`, `useLessonReset.ts`, `CONTEXT.md`.

What the lesson format expresses today:

- `Lesson`: `chapters`, `files`, `immutable`. The `krgz-lesson` block reads only `immutable` (`readLessonBlock` rejects every other key as `unknown-key`).
- `Step`: `adjustments`, `removals`, `locks`, `editor` (`open`/`close`/`highlight`), `preview.url`.

What Hayali writes into the sandbox:

- `setOption('explorer', ...)`, `readonly` only, from `immutable` + `locks` (`useStepLocks`). It is the only code that calls `setOption`.
- `editorTabs.open/close/closeAll`, `editorViews.highlightLines/goToLine/clearAllHighlightedLines`, `preview.navigate/reload`, reads of `preview.url/path`, and `bootstrap()` (`useStepEntry`, `KrgzHayali.vue`).
- `<KrgzSandbox :booting :multi-panel-from>` only.

Known gaps (excluded here): `explorer.hidden`, `explorer.reinstall`. `explorer.readonly` is covered by `immutable` + `locks`.

## Classification key

- **Add to format**: a lesson author owns the decision, because it depends on lesson content and is meaningful to a learner.
- **Consumer's job**: presentation or host-site policy. The consumer sets it via `setOption`/`useSandbox()` before mount, or via the `sandbox` slot. No format change.
- **Out of scope**: not expressible in a declarative Markdown lesson, or not wanted.

## Summary table

| # | Capability | Hayali sets it? | Classification |
|---|---|---|---|
| 1 | `process.packageManager` (+ derived `install`/`devServer` commands) | No | **Add to format** (lesson-wide) |
| 2 | Shown/available panels (`shownPanels`, `availablePanels`) | No (defaults apply) | **Add to format** (lesson-wide, lower priority) |
| 3 | Preview console open/closed (`preview.showConsole`/`hideConsole`) | No | **Add to format** (per step, optional) |
| 4 | `process.commands.install` / `devServer` as free strings | No | Out of scope (use `package.json` scripts) |
| 5 | `process.commands.terminal` | No | Consumer's job |
| 6 | `process.starters` (callbacks) | No | Consumer's job |
| 7 | `terminal.maxCount`, `terminal.theme` | No | Consumer's job |
| 8 | `editor.theme` | No | Consumer's job |
| 9 | `editor.suppressClose` / `EditorTabContext.suppressClose` | No | Consumer's job |
| 10 | `preview.suppressAddressBar`, `preview.suppressConsole` | No | Consumer's job |
| 11 | `KrgzSandbox` `hideExplorer` / `explorer.hide/show/toggle` | No | Consumer's job |
| 12 | `hideFullScreenToggle`, `hideThemeToggle` | No | Consumer's job |
| 13 | `hideSolveButton` / `@solve` | No (finding: dead button) | Consumer's job, plus a defect to ticket |
| 14 | `multiPanelFrom` / `fullLayoutFrom` | Yes (forwarded) | Consumer's job (already) |
| 15 | `sandbox` slot and inner slots (`explorer`, `editor`, `preview`, `terminal`, `processes`) | Exposes `sandbox` only | Consumer's job |
| 16 | `position` model, `lesson` prop | Yes | Consumer's job (already) |
| 17 | `processTabs` (open/restart/kill/close, `ProcessTabContext`) | No | Out of scope |
| 18 | WebContainer boot (`BootOptions`, `provideWebContainer`) | No | Consumer's job |
| 19 | Sub-component props (`KrgzEditor`, `KrgzEditorTabs`, `KrgzProcess`, `KrgzProcessTabs`, `KrgzPreviewConsole`) | No | Out of scope |

## Findings in detail

### 1. Package manager: add to format

- **What it does.** `setPackageManager('npm' | 'pnpm' | 'yarn')` (not reachable via `setOption`) rewrites `process.commands.install` and `.devServer` (`npm install`/`npm start`, `pnpm ...`, `yarn`/`yarn start`). It is a no-op if unchanged. Default `npm`. Source: `useSandbox.ts`, `setPackageManager`.
- **Does Hayali set it?** No. `bootstrap()` runs right after the boot mount (`KrgzHayali.vue`, `watch(container)`), always with the defaults.
- **Reasoning.** The package manager is a property of the lesson's own `package.json` and lockfile, which the lesson already owns as an immutable file. A lesson teaching pnpm workspaces cannot run today without the consumer calling `setPackageManager()` before the container resolves, which couples the host page to lesson content. It is a closed enum, so it needs no escape hatch. Suggested key: `packageManager` in the `krgz-lesson` block. Ordering is feasible: Hayali controls when `bootstrap()` runs, so it can call `setPackageManager()` first. Caveat: `useSandbox` is a shared singleton, so this mutates global state that outlives the component. Like `useStepLocks`, it needs cleanup (restore the previous value) on scope dispose.

### 2. Shown and available panels: add to format (lower priority)

- **What it does.** `KrgzSandbox` models `availablePanels` (default all four: `code`, `processes`, `result`, `terminal`) and `shownPanels` (default `code`, `result`). `useSandboxPanels` enforces at least one main panel and at most one drawer panel.
- **Does Hayali set it?** No. The default `KrgzSandbox` is rendered with only `booting` and `multi-panel-from`, so every Hayali lesson opens with code + result and all four toggles.
- **Reasoning.** Content decides this. A Node-script or CLI lesson has no preview, so a permanently empty Result panel is noise. A shell lesson wants the terminal open. Step-level `preview.url` already assumes the Result panel exists: with `result` unavailable, `preview.navigate` would queue a pending path that never applies (`useSandbox.ts`, `applyPendingPreviewPath` needs `previewFrame`). So the format and the panel set are already coupled implicitly. Suggested shape: lesson-wide `panels: { available?, shown? }`, using `Panel` values. Lower priority than #1 because a consumer can already do it by passing the `sandbox` slot (#15), at the cost of re-wiring `booting`/`ready` themselves.

### 3. Preview console visibility: add to format (optional)

- **What it does.** `preview.showConsole()`/`hideConsole()`/`consoleShown` toggle the console under the preview. `preview.suppressConsole` removes the toggle button.
- **Does Hayali set it?** No.
- **Reasoning.** A step about `console.log` wants the console open on entry. It is per step, idempotent and derived from the step alone, so it fits Step Entry (`useStepEntry`) and sits naturally next to `preview.url` (for example `preview: { url, console: true }`). Cheap, but only worthwhile if a real lesson needs it, hence optional. The learner can still toggle it themselves, unlike a lock.

### 4. Free-form `install` / `devServer` commands: out of scope

- **What it does.** `process.commands.install` and `.devServer` are arbitrary strings (`strToCmd` splits them). `bootstrap()` runs install, awaits its exit, then starts the dev server.
- **Reasoning.** Everything a lesson would put there is already expressible in the lesson's own immutable `package.json`: dependencies drive `install`, and `scripts.start` drives `npm start` (the demo lesson does exactly this, `packages/hayali/src/assets/demo-lesson.md`). A raw command string in the format would be a second way to do the same thing, and one that runs arbitrary shell. Keep it out; the package manager (#1) is the only part `package.json` cannot carry.

### 5-9. Consumer presentation and policy: consumer's job

- **`process.commands.terminal`** (default `jsh`): the shell is a WebContainer fact, not lesson content.
- **`process.starters`** (`install`/`devServer`/`terminal` callbacks): functions cannot live in Markdown. A consumer replaces them via `setOption`, for example to suppress the auto-opened terminal.
- **`terminal.maxCount`** (default 3) and **`terminal.theme`**, **`editor.theme`**: host-site look and resource limits, and the theme callbacks are functions. Same for any dark/light handling.
- **`editor.suppressClose`**, **`EditorTabContext.suppressClose`**: a tab-chrome default. Lessons already steer tabs with `editor.open/close`, and a learner who closes a tab can reopen it from the explorer or the next Step Entry.

All are set by the host via `useSandbox().setOption(...)` before mounting. Hayali does not set them, so there is no conflict.

### 10. Preview chrome: consumer's job

`preview.suppressAddressBar`, `preview.suppressConsole`: pure chrome. The lesson's `preview.url` works with or without an address bar. If a lesson ever needs the console shown (#3), it is a per-step state, not this chrome flag, so the two stay separate.

### 11. Explorer visibility: consumer's job

`hideExplorer` (prop), `explorer.hide()/show()/toggle()/shown`. The author already shapes what the explorer shows through `hidden` patterns (known gap, separate ticket). Hiding the whole panel is layout, and `KrgzSandbox` re-shows it when the last editor tab closes (unless `hideExplorer`). Revisit only if panels (#2) get a lesson key, since they would sit together.

### 12-13. Toolbar buttons: consumer's job, with one defect

- **`hideFullScreenToggle`, `hideThemeToggle`**: host chrome.
- **`hideSolveButton` / `@solve`**: the default `KrgzSandbox` shows a solve (lightbulb) button unless `hideSolveButton` is set (`KrgzSandboxPanelToggles.vue`, `v-if="!hideSolveButton"`). Hayali neither sets `hide-solve-button` nor handles `@solve` on its `KrgzSandbox`, so in a stock Hayali lesson the button is rendered and does nothing. This is a defect in Hayali's wiring, not a format gap: ticket it separately (hide it for now). A real "show solution" is a feature that would need its own design (it conflicts with Reset and Dirty semantics), so it is out of scope for this spec.

### 14-16. Layout, slots and models: already consumer's

- `fullLayoutFrom` and `multiPanelFrom` are width breakpoints of the host container; Hayali already exposes them as props (the map lists them as out of scope).
- Slots: Hayali has one, `sandbox` (props `ready`, `multiPanelFrom`), and replaces the whole default `KrgzSandbox`. The inner `KrgzSandbox` slots (`explorer`, `editor`, `preview`, `terminal`, `processes`) are reachable only by replacing the `sandbox` slot. That is deliberate escape-hatch design and nothing a lesson file should reference.
- `position` (v-model) and `lesson`: routing and data, owned by the consumer.

### 17. `processTabs` and `ProcessTabContext`: out of scope

`processTabs.open(id, label, context)` takes `command`, `args`, `canRestart`, `canStop`, `isHidden`, `isTerminal`, `suppressInput`, `suppressClose`. A "run this command on entering the step" directive would need these. It is out of scope because Step Entry must be idempotent and derived from the step alone (`CONTEXT.md`); spawning a process is neither (re-entering a step would spawn again), and the dev server already restarts via the `reinstall` watcher. Authors who need a command can add a script to `package.json`.

### 18. WebContainer boot: consumer's job

Hayali never boots the container; the consumer provides it (`provideWebContainer`, `useSandboxBoot(options?: BootOptions)`, `useSandboxBoot.ts`). Boot options belong to the host page, as does the cross-origin isolation requirement that `useIsolationWarning` checks.

### 19. Sub-component props: out of scope

`KrgzEditor` (`disabled`, `path`), `KrgzEditorTabs` (`hideExplorerToggle`), `KrgzProcess` (`tab`), `KrgzProcessTabs` (`mode`), `KrgzPreviewConsole` (`logs`, events), `KrgzSandboxCodePanel` (`hideExplorer`). These are internal wiring between sandbox pieces or custom-layout props. A lesson file has no business with them.

## Recommendation for the spec

1. Add `packageManager` to the `krgz-lesson` block next to `immutable`, `hidden` and `reinstall` (#1).
2. Optionally add lesson-wide `panels` (#2) and a per-step `preview.console` (#3). Neither is needed by the existing demo lesson, so graduate them only if a real lesson wants them.
3. Everything else stays with the consumer or out of the format.
4. Ticket the dead solve button separately (#13).

## Open questions

- Should `packageManager` default to `npm` when absent, or inherit whatever the consumer set (given the singleton `useSandbox`)? The first is simpler and deterministic; the second respects hosts that already call `setPackageManager()`.
- If `panels` is added, does it also need to validate against `preview.url` use (a `validateLesson` rule: preview directive with `result` unavailable)?
- Is a "solve" feature wanted at all, or should the button simply be hidden?
