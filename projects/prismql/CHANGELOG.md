# Changelog

All notable changes to `@prismql/angular` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased] - 2026-12-13

### Added

* **Preset Popup Close Control:** Added a close button to the saved-presets popup and document-level `Escape` key handling for closing open PrismQL popovers.
* **Preset Lifecycle Events:** Added `presetSaved`, `presetUpdated`, `presetDeleted`, and `presetActionFailed` outputs so applications can display success and error feedback for preset operations.
* **Sortable Field Metadata:** Added the optional `sortable` property to `PrismQlFieldConfig`; fields can now disable `ORDER BY` participation.
* **Sort Validation Coverage:** Added client-side validation for duplicate sort fields and invalid sort directions.

### Fixed

* **Preset Save & Update Error Handling:** Preset changes now wait for `PrismQlPresetService` confirmation, surface REST failures in the preset form, and update the local preset list only after a successful save or update.
* **Preset Delete & Default Error Handling:** Added failure handling and preset refresh behavior for delete and default-preset operations instead of silently ignoring service errors.
* **`ORDER BY` Field Validation:** The validator and autocomplete now reject or exclude non-sortable fields.
* **Duplicate Sort Fields:** The validator rejects display-name or column-name repetitions of the same field, case-insensitively.
* **Sort Direction Validation:** Mixed-case `ASC` and `DESC` values are normalized and invalid directions report a field-specific validation error.
* **Autocomplete Sort Fields:** `PrismQlEngine` now excludes fields marked `sortable: false` from `ORDER BY` suggestions.

---

## [1.1.1] - 2026-12-11

### Added

* **Mixed Calendar & `TODAY ± N` Date Ranges (`BETWEEN`):** Users can now independently toggle **Start Date** and **End Date** between a Calendar picker and a `TODAY ± N` relative offset—enabling mixed expressions such as `(TODAY - 2) AND "2026-12-20"` with a live combined expression preview and start-before-end date validation.


### Fixed

* **Missing Shared Checkbox in Preset Popovers:** Added the **"Share this preset with team (Shared)"** checkbox to both the Save Preset and Edit Preset forms, respecting `allowShare` and persisting `isShared` on create and edit.
* **Popover Label Click Handling:** Updated `keepPopoverOpen()` to allow `<label>` clicks so toggling checkboxes via their text labels does not prematurely close the popover.

### Fixed

* **Packaged Presets, Help & Date Picker UI:** Restored the Presets dropdown/save controls, Help popover (Default, Replace, and Append modes), and Date Picker popover inside the packaged `PrismQlEditorComponent` template.
* **Async Suggestion Providers:** Restored full `registerSuggestionProvider()` execution for value autocomplete (supporting both async functions and Angular service + `methodName` bindings, matching `columnId`, `displayName`, or `entityName.columnId`) with stale-request protection for fast typing.


### Added

* **Auto-Wrapping & Auto-Expanding Query Editor:** Replaced the single-line input with a CSS Grid-stacked `<textarea>` and syntax-highlighted backdrop so long, multi-clause queries wrap automatically and remain 100% visible without horizontal scrolling.
* **Fully Customizable Buttons (`configureButtons()` & `[buttonsConfig]`):** Added customization for all 5 buttons (`help`, `reset`, `search`, `presetsDropdown`, `savePreset`), supporting custom icons (`iconUrl`, `iconAlt`, `iconPosition`, `iconClass`, `iconStyle`), labels, tooltips, ARIA labels, CSS classes, inline styles, visibility flags, and `<ng-template>` slots (`[helpButtonTemplate]`, `[resetButtonTemplate]`, `[searchButtonTemplate]`).
* **Automated API Unit Test Suite (UTC):** Added `prismql-api.spec.ts` (10 Angular `TestBed` unit test cases) and an interactive browser UTC runner validating every public PrismQL API.

### Changed

* **Removed Tailwind CSS Dependency:** `@prismql/angular` is now 100% self-contained with scoped `.prismql-*` styles wired to `--prismql-*` CSS custom properties, working out of the box in Angular Material, PrimeNG, Bootstrap, Tailwind, SCSS, and plain CSS apps.
* **Top-Anchored Action Controls:** Anchored the status indicator, Help, Reset, Search, and Preset controls to the top row (`align-items: flex-start`) so they stay aligned as wrapped queries expand vertically.
* **Pasted Newline Normalization:** Normalized pasted line breaks to spaces while keeping `Enter` bound to suggestion selection or query submission.

### Fixed

* **Multi-Line Hover-to-Remove (`×`) Positioning:** Updated clause hover hit-testing to track both X and Y coordinates so the remove button aligns accurately across wrapped lines.
* **Strict TypeScript Build Compatibility:** Fixed literal type widening (`'LOGIC' as const`, `'SORT' as const`) in `PrismQlEngine.getSuggestions()` for production APF builds.

---

## [1.0.0] - 2026-12-09

### Added

* **JQL-Like Query Engine & Validator (`PrismQlEngine` / `PrismQlSyntaxValidator`):** Tokenizer, recursive-descent syntax validator, live wavy-red error underlining, regex & number validation, and automatic `entity.column` + `TODAY ± N` ISO date mapping.
* **Context-Aware Autocomplete:** Suggestions for fields, type-specific operators (`string`, `number`, `date`), static `suggestList` values, async suggestion providers, logical operators (`AND`, `OR`, `ORDER BY`), and sort directions (`ASC`, `DESC`).
* **Date Picker & `TODAY ± N` Expressions:** Built-in popover supporting Calendar dates (`YYYY-MM-DD`), relative `TODAY ± N` offsets, quick presets, and `BETWEEN` ranges with start/end validation.
* **Mandatory Fields & Smart Reset:** Protects mandatory filters from hover removal and preserves them when clicking **Reset**.
* **Saved Presets System:** Built-in preset dropdown, save/edit/delete/default/share workflows, configurable placement (`right`, `left`, `top`, `bottom`), validation hooks, and pluggable `PrismQlPresetService`.
* **Customizable Help Documentation:** Built-in 4-card syntax guide with `replace` and `append` modes supporting Markdown, HTML, structured sections, external doc links, and custom click interceptors.
* **CSS Custom Property Theming:** Full surface, border, button, popover, and syntax token theming via `--prismql-*` CSS variables.