import { Component, signal } from '@angular/core';
import { PresetStorageService } from './preset-storage.service';
import { PrismQlEditorApi, PrismQlEditorComponent, PrismQlFieldConfig, PrismQlPresetConfig, PrismQlPresetPlacement } from '@prismql/angular';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [PrismQlEditorComponent],
  templateUrl : './app.component.html'
  
})
export class AppComponent {

readonly placements: PrismQlPresetPlacement[] = ['right', 'left', 'top', 'bottom'];
  readonly theme = signal<'default' | 'dark' | 'emerald'>('default');
  readonly presetPlacement = signal<PrismQlPresetPlacement>('right');
  readonly helpMode = signal<'default' | 'replace' | 'append'>('default');
  readonly helpVisible = signal(true);
  readonly customButtons = signal(false);
  readonly mappedQuery = signal('');
  readonly rawQuery = signal('');
  readonly apiLog = signal('Initializing PrismQL...');
  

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

  private api?: PrismQlEditorApi;

  constructor(private readonly presetService: PresetStorageService) {}

  async onReady(api: PrismQlEditorApi): Promise<void> {
    this.api = api;
    api.registerSuggestionProvider('status', async (_field: PrismQlFieldConfig, term: string) => {
      const items = ['Open', 'In Progress', 'Escalated', 'Resolved', 'Closed'];
      const q = term.trim().toLowerCase();
      return q ? items.filter(x => x.toLowerCase().includes(q)) : items;
    });
  
    api.configureDatePicker({
      showCalendar: true,
      showTodayOffset: true,
      showQuickPresets: true,
     
      minDate: '2024-01-01',
      maxDate: '2028-12-31'
    });

    api.configurePresets({
      visible: true,
      placement: this.presetPlacement(),
      allowSave: true,
      allowDuplicateNames: false,
      validatePresetEdit: (p: PrismQlPresetConfig) =>
        p.isShared ? { valid: false, message: 'Shared presets are read-only.' } : { valid: true },
      validatePresetDelete: (p: PrismQlPresetConfig) =>
        p.isShared ? { valid: false, message: 'Shared presets cannot be deleted.' } : { valid: true }
    });

    await api.setPresetService(this.presetService, { applyDefault: true });
    this.mappedQuery.set(api.getMappedQuery());
    this.apiLog.set('Editor ready: loaded fields, async suggestions, Date Picker & preset service.');
  }

  onQueryChange(): void {
    if (this.api) {
     this.mappedQuery.set(this.api.getMappedQuery());
     this.rawQuery.set(this.api.getQuery());
    } 
  }

  onSearch(mapped: string): void {
    this.mappedQuery.set(mapped);
    this.apiLog.set(`search emitted -> ${mapped}`);
  }

  onPresetApplied(p: PrismQlPresetConfig): void {
    this.apiLog.set(`presetApplied -> "${p.label}"`);
  }

  setPresetPlacement(p: PrismQlPresetPlacement): void {
    this.presetPlacement.set(p);
    this.api?.configurePresets({ placement: p });
    this.apiLog.set(`configurePresets({ placement: '${p}' })`);
  }

  setHelpMode(mode: 'default' | 'replace' | 'append'): void {
    this.helpMode.set(mode);
    if (mode === 'default') {
      this.api?.configureHelp({
        visible: this.helpVisible(),
        title: 'How to Use PrismQL',
        customMarkdown: undefined,
        customHtml: undefined
      });
    } else {
      this.api?.configureHelp({
        visible: this.helpVisible(),
        title: mode === 'replace' ? 'Team Query Guide (Custom Markdown)' : 'PrismQL + Team Rules',
        mode,
        customMarkdown:
          '## Team Filtering Rules\n- Always keep `Project` filtered.\n- Use `"Created Date" BETWEEN (TODAY - 7) AND TODAY` for weekly reports.'
      });
    }
    this.apiLog.set(`configureHelp({ mode: '${mode}' })`);
  }

  toggleHelpVisible(): void {
    const next = !this.helpVisible();
    this.helpVisible.set(next);
    this.api?.configureHelp({ visible: next });
    this.apiLog.set(`configureHelp({ visible: ${next} })`);
  }

  toggleCustomButtons(): void {
    const next = !this.customButtons();
    this.customButtons.set(next);

    if (next) {
      const svgUri = (path: string, stroke = '#ffffff') =>
        `data:image/svg+xml;utf8,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
        )}`;

      this.api?.configureButtons({
        help: {
          label: 'Guide',
          iconUrl: svgUri('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>', '#4338ca'),
          buttonStyle: { background: '#eef2ff', color: '#4338ca', borderColor: '#c7d2fe', borderRadius: '8px', padding: '0 10px' }
        },
        reset: {
          label: 'Clear',
          iconUrl: svgUri('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>', '#991b1b'),
          buttonStyle: { background: '#fef2f2', color: '#991b1b', borderColor: '#fecaca', borderRadius: '9999px' }
        },
        search: {
          label: 'Run',
          iconUrl: svgUri('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>', '#ffffff'),
          buttonStyle: { background: 'linear-gradient(135deg, #4f46e5, #0ea5e9)', color: '#ffffff', borderRadius: '9999px', padding: '6px 16px' }
        },
        presetsDropdown: {
          label: 'Views',
          iconUrl: svgUri('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>', '#b45309'),
          buttonStyle: { background: '#fffbeb', color: '#92400e', borderColor: '#fde68a' }
        },
        savePreset: {
          label: 'Pin',
          iconUrl: svgUri('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>', '#065f46'),
          buttonStyle: { background: '#ecfdf5', color: '#065f46', borderColor: '#a7f3d0' }
        }
      });
      this.apiLog.set('configureButtons(): Applied custom icons, labels & styles to all 5 buttons.');
    } else {
      this.api?.configureButtons({
        help: { label: undefined, iconUrl: undefined, buttonStyle: undefined },
        reset: { label: 'Reset', iconUrl: undefined, buttonStyle: undefined },
        search: { label: 'Search', iconUrl: undefined, buttonStyle: undefined },
        presetsDropdown: { label: undefined, iconUrl: undefined, buttonStyle: undefined },
        savePreset: { label: undefined, iconUrl: undefined, buttonStyle: undefined }
      });
      this.apiLog.set('configureButtons(): Restored default PrismQL buttons.');
    }
  }

  insertLongQuery(): void {
    this.api?.setQuery(
      'Project = "CORE" AND Status IN ("Open", "In Progress", "Resolved") AND "Ticket Code" = "CORE-104" AND Amount >= 250 AND "Created Date" BETWEEN (TODAY - 30) AND TODAY ORDER BY Amount DESC, "Created Date" ASC'
    );
    this.apiLog.set('Inserted a long multi-clause query to showcase automatic wrapping & expansion.');
  }


  
}
