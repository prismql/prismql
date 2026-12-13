# @prismql/angular

A zero-dependency, Tailwind-free Jira JQL-like query editor library for Angular (`>= 17.0.0`) featuring real-time syntax highlighting, validation, `entity.column` mapping, auto-wrapping & auto-expanding input, customizable buttons, a mixed Calendar & `TODAY ± N` date picker, customizable Help documentation, saved presets with sharing & validation hooks, and CSS custom property theming.

> **Release History:** See [RELEASE_NOTES.md](./RELEASE_NOTES.md) for the full changelog and upgrade guides.

---

## Table of Contents

1. [Features Overview](#features-overview)
2. [Installation](#installation)
3. [Quick Start](#quick-start)
4. [Field Configuration (`PrismQlFieldConfig`)](#field-configuration-prismqlfieldconfig)
5. [Component Inputs & Outputs](#component-inputs--outputs)
6. [Complete Imperative API Reference (`PrismQlEditorApi`)](#complete-imperative-api-reference-prismqleditorapi)
   - [6.1 `loadFields()` & `getFields()`](#61-loadfields--getfields)
   - [6.2 `registerSuggestionProvider()`](#62-registersuggestionprovider)
   - [6.3 `setQuery()`, `getQuery()`, `getMappedQuery()`](#63-setquery-getquery-getmappedquery)
   - [6.4 `validate()` & `reset()`](#64-validate--reset)
   - [6.5 `configureButtons()`](#65-configurebuttons)
   - [6.6 `configureDatePicker()`](#66-configuredatepicker)
   - [6.7 `configureHelp()`](#67-configurehelp)
   - [6.8 `configurePresets()`](#68-configurepresets)
   - [6.9 `setPresetService()`, `setDefaultPresetOverride()`, `getPresets()`](#69-setpresetservice-setdefaultpresetoverride-getpresets)
7. [Custom Button Templates (`<ng-template>`)](#custom-button-templates-ng-template)
8. [Auto-Wrapping & Auto-Expanding Editor](#auto-wrapping--auto-expanding-editor)
9. [Date Picker & Mixed Calendar / `TODAY ± N` Ranges](#date-picker--mixed-calendar--today--n-ranges)
10. [Theming with CSS Custom Properties](#theming-with-css-custom-properties)
11. [Headless Engine (`PrismQlEngine`) & Utilities](#headless-engine-prismqlengine--utilities)
12. [Building Locally & Generating a `.tgz` Package](#building-locally--generating-a-tgz-package)
13. [Running Automated API Unit Tests (UTC)](#running-automated-api-unit-tests-utc)
14. [License](#license)

---

## Features Overview

* **Zero CSS Framework Dependencies:** 100% self-contained `.prismql-*` scoped styles wired to `--prismql-*` CSS variables—works out of the box with Angular Material, PrimeNG, Bootstrap, Tailwind, SCSS, or plain CSS.
* **Auto-Wrapping & Auto-Expanding Input:** Long queries wrap across multiple lines and expand vertically so the entire query stays visible at all times, including multi-line hover-to-remove (`×`) clause badges.
* **Customizable Buttons:** Replace icons (`iconUrl`), labels, tooltips, classes, inline styles, or full `<ng-template>` markup for every button (`help`, `reset`, `search`, `presetsDropdown`, `savePreset`).
* **Real-Time Validation & Query Mapping:** Live wavy-red error underlining, regex & number validation, mandatory field enforcement, and automatic `entity.column` + `TODAY ± N` ISO date mapping.
* **Smart Autocomplete & Async Providers:** Context-aware suggestions for fields, type-specific operators, static `suggestList` values, and async providers (functions or Angular services).
* **Mixed Calendar & `TODAY ± N` Date Picker:** Supports `=` and `BETWEEN`, allowing users to independently choose a Calendar date or `TODAY ± N` for Start Date and End Date (e.g., `(TODAY - 2) AND "2026-12-15"`).
* **Saved Presets with Sharing & Persistence:** Configurable placement (`right`, `left`, `top`, `bottom`), Shared/Private checkbox, default preset overrides, save/edit/delete validation hooks, and pluggable `PrismQlPresetService`.
* **Customizable Help Documentation:** Keep the built-in 4-card guide, replace it, or append custom Markdown, HTML, structured sections, external doc links, or click interceptors.

---

## Installation

```bash
npm install @prismql/angular
```

> **Peer Dependencies:** `@angular/core >= 17.0.0`, `@angular/common >= 17.0.0`, `@angular/platform-browser >= 17.0.0`.

---

## Quick Start

`PrismQlEditorComponent` is a standalone Angular component. Import it directly into your component and capture the `PrismQlEditorApi` from `(ready)`:

```ts
import { Component, signal } from '@angular/core';
import {
  PrismQlEditorApi,
  PrismQlEditorComponent,
  PrismQlFieldConfig,
  PrismQlPresetConfig
} from '@prismql/angular';

@Component({
  selector: 'app-ticket-search',
  standalone: true,
  imports: [PrismQlEditorComponent],
  template: `
    <prismql-editor
      [fields]="fields"
      placeholder='e.g. Project = "CORE" AND "Created Date" BETWEEN (TODAY - 7) AND TODAY'
      (ready)="onEditorReady($event)"
      (queryChange)="onQueryChange($event)"
      (search)="onSearch($event)"
      (presetApplied)="onPresetApplied($event)"
    ></prismql-editor>

    <pre>{{ mappedQuery() }}</pre>
  `
})
export class TicketSearchComponent {
  readonly mappedQuery = signal('');
  private api?: PrismQlEditorApi;

  readonly fields: PrismQlFieldConfig[] = [
    {
      entityName: 'ticket',
      columnId: 'tenant_id',
      displayName: 'Project',
      type: 'string',
      mandatory: true,
      defaultOperator: '=',
      defaultValue: 'CORE',
      suggestList: ['CORE', 'BILLING', 'INFRA']
    },
    {
      entityName: 'ticket',
      columnId: 'status',
      displayName: 'Status',
      type: 'string',
      suggestList: ['Open', 'In Progress', 'Resolved', 'Closed']
    },
    {
      entityName: 'ticket',
      columnId: 'ticket_code',
      displayName: 'Ticket Code',
      type: 'string',
      regex: '^[A-Z]{2,5}-\\d+$',
      regexErrorMessage: 'Must match format like CORE-101'
    },
    {
      entityName: 'billing',
      columnId: 'amount',
      displayName: 'Amount',
      type: 'number'
    },
    {
      entityName: 'ticket',
      columnId: 'created_date',
      displayName: 'Created Date',
      type: 'date'
    }
  ];

  onEditorReady(api: PrismQlEditorApi): void {
    this.api = api;
    this.mappedQuery.set(api.getMappedQuery());
  }

  onQueryChange(_rawQuery: string): void {
    if (this.api) this.mappedQuery.set(this.api.getMappedQuery());
  }

  onSearch(mapped: string): void {
    this.mappedQuery.set(mapped);
    // Example mapped output:
    // ticket.tenant_id = "CORE" AND ticket.created_date BETWEEN "2026-12-04" AND "2026-12-11"
  }

  onPresetApplied(preset: PrismQlPresetConfig): void {
    console.log('Applied preset:', preset.label);
  }
}
```

---

## Field Configuration (`PrismQlFieldConfig`)

Each item in `[fields]` (or passed to `api.loadFields()`) defines a searchable field:

| Property | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `columnId` | `string` | Yes | Backend column identifier used in `mappedQuery`. |
| `displayName` | `string` | Yes | Human-readable label shown to users in autocomplete and the editor. |
| `type` | `'string' \| 'number' \| 'date'` | Yes | Determines allowed operators and value validation rules. |
| `entityName` | `string` | No | Optional entity/table prefix (maps to `entityName.columnId`, e.g., `ticket.status`). |
| `mandatory` / `required` | `boolean` | No | Marks the field as mandatory—cannot be removed via hover `×` or Reset. |
| `defaultOperator` | `string` | No | Operator used when auto-populating mandatory defaults (defaults to `'='`). |
| `defaultValue` | `string` | No | Initial value used when auto-populating mandatory defaults. |
| `suggestList` | `string[]` | No | Static autocomplete value suggestions for `=` / `IN` / `NOT IN`. |
| `regex` | `string` | No | Regular expression pattern validated against `string` field values. |
| `regexErrorMessage` | `string` | No | Custom validation message shown when `regex` fails. |

### Supported Operators by Field Type

| Field Type | Supported Operators |
| :--- | :--- |
| `string` | `=`, `!=`, `~`, `!~`, `IN`, `NOT IN` |
| `number` | `=`, `!=`, `>`, `>=`, `<`, `<=`, `IN`, `NOT IN` |
| `date` | `=`, `BETWEEN` |

---

## Component Inputs & Outputs

### Inputs (`@Input()`)

| Input | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `fields` | `PrismQlFieldConfig[]` | `[]` | Field definitions for autocomplete, validation, and mapping. |
| `presets` | `PrismQlPresetConfig[]` | `[]` | Initial list of saved query presets. |
| `defaultPresetId` | `string \| null` | `null` | Overrides which preset is marked and applied as default. |
| `placeholder` | `string` | `'Enter PrismQL query...'` | Placeholder text when the query is empty. |
| `customHelp` | `Partial<PrismQlHelpConfig>` | `{ visible: true }` | Declarative Help popover configuration. |
| `datePickerConfig` | `Partial<PrismQlDatePickerConfig>` | `{ showCalendar: true, showTodayOffset: true, showQuickPresets: true }` | Declarative Date Picker configuration. |
| `presetConfig` | `Partial<PrismQlPresetControlsConfig>` | `{ visible: true, placement: 'right' }` | Declarative Preset controls & validation hooks. |
| `buttonsConfig` | `Partial<PrismQlButtonsConfig>` | `{}` | Declarative customization for all 5 buttons. |
| `helpButtonTemplate` | `TemplateRef<unknown>` | `undefined` | Custom Angular template for the Help button. |
| `resetButtonTemplate` | `TemplateRef<unknown>` | `undefined` | Custom Angular template for the Reset button. |
| `searchButtonTemplate` | `TemplateRef<unknown>` | `undefined` | Custom Angular template for the Search button. |

### Outputs (`@Output()`)

| Output | Payload Type | Description |
| :--- | :--- | :--- |
| `ready` | `PrismQlEditorApi` | Emitted once on init with the imperative API handle. |
| `queryChange` | `string` | Emitted on every change to the raw user query text. |
| `search` | `string` | Emitted when the user submits a valid query (Search button or `Enter`), carrying the mapped query. |
| `presetApplied` | `PrismQlPresetConfig` | Emitted when a user selects a preset from the dropdown. |
| `presetSaved` | `PrismQlPresetConfig` | Emitted after a preset is successfully saved by `PrismQlPresetService`. |
| `presetUpdated` | `PrismQlPresetConfig` | Emitted after a preset is successfully updated by `PrismQlPresetService`. |
| `presetDeleted` | `PrismQlPresetConfig` | Emitted after a preset is successfully deleted by `PrismQlPresetService`. |
| `presetActionFailed` | `{ operation: 'save' \| 'update' \| 'delete' \| 'setDefault'; message: string }` | Emitted when a preset service operation fails, with a user-readable error message. |

---

## Complete Imperative API Reference (`PrismQlEditorApi`)

Capture `api` via `(ready)="onEditorReady($event)"`. Every method on `PrismQlEditorApi` is documented below with examples.

### Quick Summary Table

| Method | Return Type | Purpose |
| :--- | :--- | :--- |
| `loadFields(source, options?)` | `Promise<void>` | Load or replace fields from an array or async loader function. |
| `getFields()` | `PrismQlFieldConfig[]` | Get the currently loaded field definitions. |
| `registerSuggestionProvider(fieldKey, provider, methodName?)` | `void` | Register an async value suggestion function or Angular service method. |
| `setQuery(query)` | `void` | Programmatically set the raw query string. |
| `getQuery()` | `string` | Get the current raw query string. |
| `getMappedQuery()` | `string` | Get the mapped query (`entity.column` + resolved `TODAY ± N` ISO dates). |
| `validate()` | `PrismQlSyntaxResult` | Validate the current query and return `{ isValid, errors, mappedQuery }`. |
| `reset()` | `void` | Remove optional filters & `ORDER BY` while keeping mandatory fields. |
| `configureButtons(config)` | `void` | Customize icons, labels, classes, styles & visibility of all buttons. |
| `configureDatePicker(config)` | `void` | Configure Calendar, `TODAY ± N`, quick presets, min/max dates & interceptor. |
| `configureHelp(config)` | `void` | Configure Help popover visibility, title, mode, Markdown/HTML & click handler. |
| `configurePresets(config)` | `void` | Configure Preset placement, sharing, permissions & validation hooks. |
| `setPresetService(service, options?)` | `Promise<void>` | Connect a persistence service (REST API / `localStorage`) for presets. |
| `setDefaultPresetOverride(presetId, applyNow?)` | `void` | Override the active default preset and optionally apply it immediately. |
| `getPresets()` | `PrismQlPresetConfig[]` | Get the current list of saved presets. |

---

### 6.1 `loadFields()` & `getFields()`

Load fields dynamically from a backend API or update them at runtime.

```ts
// Load fields asynchronously from an API
await api.loadFields(
  async () => {
    const res = await fetch('/api/metadata/ticket-fields');
    return res.json();
  },
  {
    preserveExistingQuery: false, // keep current query if true
    resetQueryToDefaults: true    // rebuild mandatory default query
  }
);

// Inspect currently loaded fields
const currentFields = api.getFields();
console.log('Loaded fields:', currentFields.length);
```

---

### 6.2 `registerSuggestionProvider()`

Attach dynamic async value autocomplete to any field. Lookup matches `columnId`, `displayName`, or `entityName.columnId` (case-insensitive).

```ts
// Option A: Register an async function
api.registerSuggestionProvider('status', async (field, searchTerm) => {
  const res = await fetch(`/api/statuses?q=${encodeURIComponent(searchTerm)}`);
  return res.json(); // e.g., ['Open', 'In Progress', 'Escalated']
});

// Option B: Bind an existing Angular service instance + method name
api.registerSuggestionProvider('tenant_id', this.projectMetadataService, 'searchProjects');
```

---

### 6.3 `setQuery()`, `getQuery()`, `getMappedQuery()`

Read or update the query programmatically and retrieve the backend-ready mapped query.

```ts
// Set raw query text in the editor
api.setQuery('Project = "CORE" AND "Created Date" BETWEEN (TODAY - 7) AND TODAY');

// Read raw display query
console.log(api.getQuery());
// -> Project = "CORE" AND "Created Date" BETWEEN (TODAY - 7) AND TODAY

// Read mapped query (entity.column + resolved YYYY-MM-DD dates)
console.log(api.getMappedQuery());
// -> ticket.tenant_id = "CORE" AND ticket.created_date BETWEEN "2026-12-04" AND "2026-12-11"
```

---

### 6.4 `validate()` & `reset()`

Run syntax, regex, date-range, and mandatory field validation on demand, or reset optional clauses.

```ts
const result = api.validate();

if (!result.isValid) {
  for (const err of result.errors) {
    console.error(`[${err.start}..${err.end}] ${err.message}`);
  }
} else {
  console.log('Valid mapped query:', result.mappedQuery);
}

// Strip optional filters & ORDER BY while keeping mandatory clauses (e.g., Project = "CORE")
api.reset();
```

---

### 6.5 `configureButtons()`

Customize any combination of `help`, `reset`, `search`, `presetsDropdown`, and `savePreset`.

#### `PrismQlButtonConfig` Properties

| Property | Type | Description |
| :--- | :--- | :--- |
| `visible` | `boolean` | Show or hide the button (defaults to `true`). |
| `label` | `string` | Custom button text label. |
| `iconUrl` | `string` | URL or inline SVG data URI for a custom icon image. |
| `iconAlt` | `string` | Alt text for the icon `<img>`. |
| `iconPosition` | `'left' \| 'right'` | Icon position relative to the label (defaults to `'left'`). |
| `iconClass` | `string` | Custom CSS class(es) on the `<img>` icon. |
| `iconStyle` | `Record<string, string>` | Inline styles on the `<img>` icon. |
| `buttonClass` | `string` | Custom CSS class(es) appended to the `<button>`. |
| `buttonStyle` | `Record<string, string>` | Inline styles on the `<button>`. |
| `tooltip` | `string` | Custom `title` tooltip. |
| `ariaLabel` | `string` | Custom `aria-label` for screen readers. |
| `hideDefaultIcon` | `boolean` | Hides the built-in icon when rendering text-only buttons. |

#### Example

```ts
api.configureButtons({
  help: {
    label: 'Guide',
    iconUrl: '/assets/icons/help.svg',
    iconAlt: 'Query Guide',
    buttonStyle: { background: '#eef2ff', color: '#4338ca', borderRadius: '8px' }
  },
  reset: {
    label: 'Clear',
    iconUrl: '/assets/icons/reset.svg',
    buttonClass: 'my-clear-btn'
  },
  search: {
    label: 'Run Query',
    iconUrl: '/assets/icons/search.svg',
    iconPosition: 'left',
    buttonStyle: { background: '#059669', color: '#ffffff', borderRadius: '9999px' }
  },
  presetsDropdown: {
    label: 'Views',
    iconUrl: '/assets/icons/star.svg'
  },
  savePreset: {
    label: 'Save View',
    iconUrl: '/assets/icons/bookmark-plus.svg'
  }
});
```

---

### 6.6 `configureDatePicker()`

Customize the built-in Date Picker for `=` and `BETWEEN` clauses on `type: 'date'` fields.

```ts
api.configureDatePicker({
  showCalendar: true,      // show native <input type="date"> picker
  showTodayOffset: true,   // show TODAY ± N selector
  showQuickPresets: true,  // show quick preset chips
  minDate: '2024-01-01',
  maxDate: '2028-12-31',
  singlePresets: [
    { label: 'TODAY', expr: 'TODAY' },
    { label: '14 Days Ago', expr: '(TODAY - 14)' }
  ],
  rangePresets: [
    { label: 'Last 7 Days', expr: '(TODAY - 7) AND TODAY' },
    { label: 'Last 90 Days', expr: '(TODAY - 90) AND TODAY' }
  ],
  onDatePickerOpen: (ctx) => {
    // Return false to intercept and open your own custom date dialog
    console.log('Opening date picker for:', ctx.field.displayName, 'mode:', ctx.mode);
  }
});
```

---

### 6.7 `configureHelp()`

Keep the built-in 4-card syntax guide, replace it with custom Markdown/HTML, append team-specific rules, link to external docs, or intercept the `?` button click.

```ts
api.configureHelp({
  visible: true,
  title: 'Team Query Guide',
  buttonTooltip: 'Open query syntax help',
  mode: 'append', // 'replace' | 'append'
  customMarkdown: `
## Team Filtering Rules
- Always keep \`Project\` filtered.
- Use \`"Created Date" BETWEEN (TODAY - 7) AND TODAY\` for weekly reports.
  `,
  documentUrl: 'https://docs.example.com/prismql',
  documentLinkLabel: 'Open Full Query Docs',
  onHelpClick: () => {
    // Return false to prevent the built-in popover and open a custom modal instead
    return true;
  }
});
```

---

### 6.8 `configurePresets()`

Control where Preset buttons appear, toggle permissions (Save, Edit, Delete, Set Default, Share), and attach async validation hooks.

```ts
api.configurePresets({
  visible: true,
  placement: 'right',          // 'right' | 'left' | 'top' | 'bottom'
  dropdownLabel: 'Views',
  saveButtonLabel: 'Save',
  allowSave: true,
  allowEdit: true,
  allowDelete: true,
  allowSetDefault: true,
  allowShare: true,            // shows "Share this preset with team (Shared)" checkbox
  minNameLength: 2,
  maxNameLength: 60,
  allowDuplicateNames: false,
  validatePresetSave: async (draft, existing) => {
    if (draft.label.toLowerCase().includes('temp')) {
      return { valid: false, message: 'Preset names cannot include "temp".' };
    }
    return { valid: true };
  },
  validatePresetEdit: (preset) =>
    preset.isShared ? { valid: false, message: 'Shared presets are read-only.' } : { valid: true },
  validatePresetDelete: (preset) =>
    preset.isShared ? { valid: false, message: 'Cannot delete shared presets.' } : { valid: true }
});
```

---

### 6.9 `setPresetService()`, `setDefaultPresetOverride()`, `getPresets()`

Persist presets to `localStorage` or a REST API by implementing `PrismQlPresetService`:

```ts
import { PrismQlPresetConfig, PrismQlPresetService } from '@prismql/angular';

class TicketPresetApiService implements PrismQlPresetService {
  async getPresets(): Promise<PrismQlPresetConfig[]> {
    const res = await fetch('/api/presets');
    return res.json();
  }
  async savePreset(preset: PrismQlPresetConfig): Promise<PrismQlPresetConfig> {
    const res = await fetch('/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(preset)
    });
    return res.json();
  }
  async updatePreset(preset: PrismQlPresetConfig): Promise<PrismQlPresetConfig> {
    const res = await fetch(`/api/presets/${preset.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(preset)
    });
    return res.json();
  }
  async deletePreset(id: string): Promise<void> {
    await fetch(`/api/presets/${id}`, { method: 'DELETE' });
  }
  async setDefaultPreset(id: string): Promise<void> {
    await fetch(`/api/presets/${id}/default`, { method: 'POST' });
  }
}

// Connect service and apply a specific default preset
await api.setPresetService(new TicketPresetApiService(), {
  defaultPresetId: 'last-7-days',
  applyDefault: true
});

// Override the default preset at runtime and apply immediately
api.setDefaultPresetOverride('my-private-view', true);

// Read current presets
console.log(api.getPresets());
```

---

## Custom Button Templates (`<ng-template>`)

For complete markup control (custom SVGs, badges, Angular Material icons, etc.), pass `<ng-template>` slots directly to `<prismql-editor>`:

```html
<ng-template #customHelp>
  <span class="badge">Docs</span>
</ng-template>

<ng-template #customReset>
  <span>Clear All</span>
</ng-template>

<ng-template #customSearch>
  <img src="/assets/icons/sparkle.svg" width="14" height="14" alt="" />
  <span>Execute</span>
</ng-template>

<prismql-editor
  [fields]="fields"
  [helpButtonTemplate]="customHelp"
  [resetButtonTemplate]="customReset"
  [searchButtonTemplate]="customSearch"
></prismql-editor>
```

---

## Auto-Wrapping & Auto-Expanding Editor

The editor automatically wraps long queries across multiple lines and grows vertically so the entire query stays visible with zero horizontal scrolling:

* **CSS Grid-Stacked `<textarea>` + Syntax Backdrop:** Keeps caret alignment and syntax highlighting pixel-locked across wrapped lines.
* **Clean Query Flow:** Pasted newlines are normalized to spaces; pressing `Enter` selects the active suggestion or submits the query.
* **Multi-Line Hover-to-Remove (`×`):** Hovering any non-mandatory field on any wrapped line positions the `×` remove badge directly beside that clause.
* **Top-Anchored Controls:** Status indicator, Help, Reset, Search, and Preset buttons stay aligned to the top row as the input expands.

---

## Date Picker & Mixed Calendar / `TODAY ± N` Ranges

When a user types a date field followed by `=` or `BETWEEN` (e.g., `"Created Date" BETWEEN `), the Date Picker opens automatically:

* **Single Date (`=`):** Pick a Calendar date (`"2026-12-11"`), a `TODAY ± N` expression (`(TODAY - 7)`), or a quick preset chip.
* **Date Range (`BETWEEN`):** Independently toggle **Start Date** and **End Date** between **Calendar** and **`TODAY ± N`**.
  * Mix and match freely—for example, Start = `TODAY - 2` and End = Calendar `"2026-12-20"` produces:
    ```text
    (TODAY - 2) AND "2026-12-20"
    ```
  * Built-in validation prevents submitting a range where the resolved start date is after the resolved end date.

---

## Theming with CSS Custom Properties

Override `--prismql-*` variables on `prismql-editor` or a parent wrapper class.

### CSS Variable Reference

| CSS Variable | Default (Light) | Purpose |
| :--- | :--- | :--- |
| `--prismql-bg` | `#ffffff` | Editor input background |
| `--prismql-text` | `#0f172a` | Editor text & caret color |
| `--prismql-border` | `#cbd5e1` | Editor border color |
| `--prismql-focus-border` | `#3b82f6` | Focused border color |
| `--prismql-focus-ring` | `rgba(59, 130, 246, 0.16)` | Focus halo color |
| `--prismql-radius` | `12px` | Corner radius for input, buttons & popovers |
| `--prismql-popover-bg` | `#ffffff` | Dropdown, Date Picker & Help background |
| `--prismql-popover-text` | `#0f172a` | Popover text color |
| `--prismql-popover-border` | `#e2e8f0` | Popover border color |
| `--prismql-btn-bg` | `#f8fafc` | Secondary button background (Help, Reset) |
| `--prismql-btn-text` | `#334155` | Secondary button text color |
| `--prismql-btn-border` | `#e2e8f0` | Secondary button border color |
| `--prismql-primary-bg` | `#2563eb` | Primary button background (Search, Save) |
| `--prismql-primary-text` | `#ffffff` | Primary button text color |
| `--prismql-preset-bg` | `#ffffff` | Preset dropdown & Save Preset background |
| `--prismql-preset-text` | `#334155` | Preset button text color |
| `--prismql-preset-border` | `#cbd5e1` | Preset button border color |
| `--prismql-tok-field` | `#1d4ed8` | Field token highlight color |
| `--prismql-tok-operator` | `#b45309` | Operator token highlight color |
| `--prismql-tok-string` | `#15803d` | Quoted string token highlight color |
| `--prismql-tok-value` | `#0f766e` | Number / date value token highlight color |
| `--prismql-tok-keyword` | `#7e22ce` | Keyword token (`AND`, `OR`, `TODAY`, `ORDER BY`) |
| `--prismql-tok-paren` | `#64748b` | Parentheses & comma highlight color |

### Example: Dark Theme

```css
.prismql-theme-dark prismql-editor {
  --prismql-bg: #0f172a;
  --prismql-text: #f8fafc;
  --prismql-border: #334155;
  --prismql-focus-border: #60a5fa;
  --prismql-focus-ring: rgba(96, 165, 250, 0.25);
  --prismql-popover-bg: #1e293b;
  --prismql-popover-text: #f8fafc;
  --prismql-popover-border: #334155;
  --prismql-btn-bg: #1e293b;
  --prismql-btn-text: #e2e8f0;
  --prismql-btn-border: #334155;
  --prismql-primary-bg: #3b82f6;
  --prismql-primary-text: #ffffff;
  --prismql-preset-bg: #1e293b;
  --prismql-preset-text: #e2e8f0;
  --prismql-preset-border: #334155;
  --prismql-tok-field: #93c5fd;
  --prismql-tok-operator: #fbbf24;
  --prismql-tok-string: #86efac;
  --prismql-tok-value: #5eead4;
  --prismql-tok-keyword: #d8b4fe;
  --prismql-tok-paren: #94a3b8;
}
```

---

## Headless Engine (`PrismQlEngine`) & Utilities

Use `PrismQlEngine` and helper functions independently of the UI component (e.g., for server-side/client-side validation, query builders, or unit tests):

```ts
import {
  PrismQlEngine,
  formatDateIso,
  isFieldMandatory,
  isValidIsoDate,
  renderPrismQlMarkdown,
  resolveTodayOffset
} from '@prismql/angular';

const engine = new PrismQlEngine(fields);

// 1. Validate & map entity.column + TODAY expressions
const validation = engine.validateAndMap('Project = "CORE" AND "Created Date" = (TODAY - 1)');
console.log(validation.isValid, validation.mappedQuery, validation.errors);

// 2. Tokenize raw query
const tokens = engine.tokenize('Status IN ("Open", "Closed")');

// 3. Get context-aware autocomplete & date picker metadata at a cursor position
const sug = engine.getSuggestions('"Created Date" BETWEEN ', 23);
console.log(sug.dateContext?.mode); // -> 'range'

// 4. Inspect syntax highlight spans
const highlights = engine.getHighlightTokens('Project = "CORE" AND Amount >= 500');

// 5. Inspect individual clauses & removability
const clauses = engine.getClauseRanges('Project = "CORE" AND Status = "Open"');
console.log(clauses[0].removable, clauses[1].removable); // -> false, true

// 6. Date & Markdown helpers
console.log(resolveTodayOffset(-7));          // e.g. '2026-12-04'
console.log(formatDateIso(new Date()));       // e.g. '2026-12-11'
console.log(isValidIsoDate('2026-12-11'));    // -> true
console.log(isFieldMandatory(fields[0]));     // -> true
const html = renderPrismQlMarkdown('## Notes\n- Use `TODAY` for relative dates.');
```

---

## Building Locally & Generating a `.tgz` Package

Follow these steps to compile `@prismql/angular` from source and generate a portable `.tgz` tarball for local testing or offline distribution:

### 1. Build the Library in Production Mode

From the Angular workspace root (`prismql-workspace/`):

```bash
ng build prismql --configuration production
```

This compiles the library in partial Ivy mode (Angular Package Format) into `dist/prismql/`.

### 2. Generate the `.tgz` Tarball

Move into the compiled output directory and run `npm pack`:

```bash
cd dist/prismql
npm pack
```

This creates a tarball in `dist/prismql/`, for example:

```text
prismql-angular-1.1.4.tgz
```

### 3. Install the Local `.tgz` in Any Angular App

From your consuming Angular application (e.g., `prismql-demo/`):

```bash
npm install /path/to/prismql-workspace/dist/prismql/prismql-angular-1.1.4.tgz
```

> **Tip (Reinstalling the Same Version):** If you rebuild without bumping `"version"` in `projects/prismql/package.json`, pass `--force` so npm refreshes its local tarball cache:
>
> ```bash
> npm install ../dist/prismql/prismql-angular-1.1.4.tgz --force
> ```

---

## Running Automated API Unit Tests (UTC)

Run the included Jasmine/Karma unit test suite (`src/app/prismql-api.spec.ts`) in your Angular project:

```bash
ng test
```

---

## License

Licensed under the [Apache License 2.0](./LICENSE).