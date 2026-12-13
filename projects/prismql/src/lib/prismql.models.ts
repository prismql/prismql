export type PrismQlFieldType = 'string' | 'number' | 'date';
export type PrismQlPresetPlacement = 'right' | 'left' | 'top' | 'bottom';

export interface PrismQlFieldConfig {
  entityName?: string;
  columnId: string;
  displayName: string;
  type: PrismQlFieldType;
  regex?: string;
  regexErrorMessage?: string;
  suggestList?: string[];
  required?: boolean;
  mandatory?: boolean;
  defaultOperator?: string;
  defaultValue?: string;
  sortable?: boolean;
}

export interface PrismQlValidationError {
  message: string;
  start: number;
  end: number;
}

export interface PrismQlSuggestion {
  label: string;
  insertValue: string;
  category: 'FIELD' | 'OPERATOR' | 'VALUE' | 'LOGIC' | 'SORT';
  detail?: string;
}

export interface PrismQlToken {
  type: 'WORD' | 'QUOTED' | 'OPERATOR' | 'LPAREN' | 'RPAREN' | 'COMMA';
  value: string;
  raw: string;
  start: number;
  end: number;
  unclosed?: boolean;
}

export type PrismQlHighlightCategory =
  | 'field'
  | 'operator'
  | 'string'
  | 'value'
  | 'keyword'
  | 'paren'
  | 'plain';

export interface PrismQlHighlightToken {
  start: number;
  end: number;
  category: PrismQlHighlightCategory;
}

export interface PrismQlClauseRange {
  index: number;
  fieldDisplayName: string;
  fieldStart: number;
  fieldEnd: number;
  clauseStart: number;
  clauseEnd: number;
  removeStart: number;
  removeEnd: number;
  removable: boolean;
}

export interface PrismQlSyntaxResult {
  isValid: boolean;
  errors: PrismQlValidationError[];
  mappedQuery: string;
}

export interface PrismQlDatePickerContext {
  field: PrismQlFieldConfig;
  mode: 'single' | 'range';
  replaceStart: number;
  replaceEnd: number;
}

export interface PrismQlDatePresetOption {
  label: string;
  expr: string;
}

export interface PrismQlDatePickerConfig {
  showCalendar?: boolean;
  showTodayOffset?: boolean;
  showQuickPresets?: boolean;
  minDate?: string;
  maxDate?: string;
  singlePresets?: PrismQlDatePresetOption[];
  rangePresets?: PrismQlDatePresetOption[];
  onDatePickerOpen?: (ctx: PrismQlDatePickerContext) => boolean | void;
}

export interface PrismQlHelpSection {
  title: string;
  description?: string;
  example?: string;
  bullets?: string[];
}

export interface PrismQlHelpConfig {
  visible?: boolean;
  title?: string;
  buttonTooltip?: string;
  mode?: 'replace' | 'append';
  sections?: PrismQlHelpSection[];
  customMarkdown?: string;
  customHtml?: string;
  documentUrl?: string;
  documentLinkLabel?: string;
  onHelpClick?: () => boolean | void;
}

export interface PrismQlButtonConfig {
  visible?: boolean;
  label?: string;
  iconUrl?: string;
  iconAlt?: string;
  iconPosition?: 'left' | 'right';
  iconClass?: string;
  iconStyle?: Record<string, string>;
  buttonClass?: string;
  buttonStyle?: Record<string, string>;
  tooltip?: string;
  ariaLabel?: string;
  hideDefaultIcon?: boolean;
}

export interface PrismQlButtonsConfig {
  help?: PrismQlButtonConfig;
  reset?: PrismQlButtonConfig;
  search?: PrismQlButtonConfig;
  presetsDropdown?: PrismQlButtonConfig;
  savePreset?: PrismQlButtonConfig;
}

export interface PrismQlPresetConfig {
  id: string;
  label: string;
  description?: string;
  query: string;
  isErrorDemo?: boolean;
  removable?: boolean;
  isDefault?: boolean;
  isShared?: boolean;
}

export interface PrismQlPresetValidationResult {
  valid: boolean;
  message?: string;
}

export interface PrismQlPresetControlsConfig {
  visible?: boolean;
  allowSave?: boolean;
  allowEdit?: boolean;
  allowDelete?: boolean;
  allowSetDefault?: boolean;
  allowShare?: boolean;
  placement?: PrismQlPresetPlacement;
  align?: 'start' | 'end' | 'between';
  dropdownLabel?: string;
  saveButtonLabel?: string;
  minNameLength?: number;
  maxNameLength?: number;
  allowDuplicateNames?: boolean;
  validatePresetSave?: (
    draft: Omit<PrismQlPresetConfig, 'id'> & { id?: string },
    existing: PrismQlPresetConfig[]
  ) => PrismQlPresetValidationResult | Promise<PrismQlPresetValidationResult>;
  validatePresetEdit?: (
    preset: PrismQlPresetConfig
  ) => PrismQlPresetValidationResult | Promise<PrismQlPresetValidationResult>;
  validatePresetDelete?: (
    preset: PrismQlPresetConfig
  ) => PrismQlPresetValidationResult | Promise<PrismQlPresetValidationResult>;
}

export interface PrismQlPresetService {
  getPresets: () => PrismQlPresetConfig[] | Promise<PrismQlPresetConfig[]>;
  savePreset?: (preset: PrismQlPresetConfig) => void | PrismQlPresetConfig | Promise<void | PrismQlPresetConfig>;
  updatePreset?: (preset: PrismQlPresetConfig) => void | PrismQlPresetConfig | Promise<void | PrismQlPresetConfig>;
  deletePreset?: (id: string) => void | Promise<void>;
  setDefaultPreset?: (id: string) => void | Promise<void>;
}

export type PrismQlFieldSource =
  | PrismQlFieldConfig[]
  | (() => PrismQlFieldConfig[] | Promise<PrismQlFieldConfig[]>);

export interface PrismQlLoadFieldsOptions {
  preserveExistingQuery?: boolean;
  resetQueryToDefaults?: boolean;
}

export interface PrismQlPresetLoadOptions {
  defaultPresetId?: string;
  applyDefault?: boolean;
}

export type PrismQlLoadSuggestionsFn = (
  field: PrismQlFieldConfig,
  searchTerm: string
) => string[] | Promise<string[]>;

export type PrismQlSuggestionProvider =
  | PrismQlLoadSuggestionsFn
  | Record<string, unknown>;

export interface PrismQlEditorApi {
  loadFields: (source: PrismQlFieldSource, options?: PrismQlLoadFieldsOptions) => Promise<void>;
  getFields: () => PrismQlFieldConfig[];
  registerSuggestionProvider: (
    fieldKey: string,
    provider: PrismQlSuggestionProvider,
    methodName?: string
  ) => void;
  setQuery: (query: string) => void;
  getQuery: () => string;
  getMappedQuery: () => string;
  validate: () => PrismQlSyntaxResult;
  reset: () => void;
  configureHelp: (config: Partial<PrismQlHelpConfig>) => void;
  configureDatePicker: (config: Partial<PrismQlDatePickerConfig>) => void;
  configurePresets: (config: Partial<PrismQlPresetControlsConfig>) => void;
  configureButtons: (config: Partial<PrismQlButtonsConfig>) => void;
  setPresetService: (service: PrismQlPresetService, options?: PrismQlPresetLoadOptions) => Promise<void>;
  setDefaultPresetOverride: (presetId: string | null, applyNow?: boolean) => void;
  getPresets: () => PrismQlPresetConfig[];
}

export const OPERATORS_BY_TYPE: Record<PrismQlFieldType, string[]> = {
  string: ['=', '!=', '~', '!~', 'IN', 'NOT IN'],
  number: ['=', '!=', '>', '>=', '<', '<=', 'IN', 'NOT IN'],
  date: ['=', 'BETWEEN']
};

export const DEFAULT_SINGLE_DATE_PRESETS: PrismQlDatePresetOption[] = [
  { label: 'TODAY', expr: 'TODAY' },
  { label: 'Yesterday', expr: '(TODAY - 1)' },
  { label: 'TODAY - 7', expr: '(TODAY - 7)' },
  { label: 'TODAY + 7', expr: '(TODAY + 7)' }
];

export const DEFAULT_RANGE_DATE_PRESETS: PrismQlDatePresetOption[] = [
  { label: 'Last 7 Days', expr: '(TODAY - 7) AND TODAY' },
  { label: 'Last 30 Days', expr: '(TODAY - 30) AND TODAY' },
  { label: 'Next 7 Days', expr: 'TODAY AND (TODAY + 7)' }
];

export const DEFAULT_PRISMQL_HELP_SECTIONS: PrismQlHelpSection[] = [
  {
    title: '1. Basic Structure',
    description: 'Combine clauses with AND, OR, and parentheses (...).',
    example: 'Status IN ("Open", "Closed") AND Amount >= 500'
  },
  {
    title: '2. Date & TODAY Filters',
    description: 'Use = or BETWEEN with YYYY-MM-DD calendar dates or TODAY ± N expressions.',
    example: '"Created Date" BETWEEN (TODAY - 7) AND TODAY'
  },
  {
    title: '3. Sorting (ORDER BY)',
    description: 'Append ORDER BY followed by field names and ASC / DESC.',
    example: 'ORDER BY Amount DESC, "Created Date" ASC'
  },
  {
    title: '4. Shortcuts & Actions',
    bullets: [
      'Ctrl+Space opens suggestions or the Date Picker.',
      'Hover over any non-mandatory field to click × and remove it.',
      'Reset strips optional filters while keeping mandatory fields intact.'
    ]
  }
];

export function isFieldMandatory(field: PrismQlFieldConfig): boolean {
  return Boolean(field.mandatory || field.required);
}

export function formatDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveTodayOffset(offsetDays: number): string {
  const dt = new Date();
  dt.setHours(0, 0, 0, 0);
  dt.setDate(dt.getDate() + offsetDays);
  return formatDateIso(dt);
}

export function isValidIsoDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function renderPrismQlMarkdown(md: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, '<code class="prismql-md-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const lines = md.split(/\r?\n/);
  const out: string[] = [];
  let inList = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) { out.push('</ul>'); inList = false; }
      continue;
    }
    if (/^###\s+/.test(line)) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h5 class="prismql-md-h5">${inline(line.slice(4))}</h5>`);
      continue;
    }
    if (/^##\s+/.test(line)) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h4 class="prismql-md-h4">${inline(line.slice(3))}</h4>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      if (!inList) { out.push('<ul class="prismql-md-list">'); inList = true; }
      out.push(`<li>${inline(line.slice(2))}</li>`);
      continue;
    }
    if (inList) { out.push('</ul>'); inList = false; }
    out.push(`<p class="prismql-md-p">${inline(line)}</p>`);
  }
  if (inList) out.push('</ul>');
  return out.join('');
}
