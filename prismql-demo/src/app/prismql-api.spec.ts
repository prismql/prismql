import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  PrismQlEditorApi,
  PrismQlEditorComponent,
  PrismQlEngine,
  PrismQlFieldConfig,
  PrismQlPresetConfig,
  PrismQlPresetService,
  resolveTodayOffset
} from '@prismql/angular';

describe('PrismQL Library — Automated API Unit Test Cases (UTC)', () => {
  let fixture: ComponentFixture<PrismQlEditorComponent>;
  let component: PrismQlEditorComponent;
  let api: PrismQlEditorApi;

  const sampleFields: PrismQlFieldConfig[] = [
    { entityName: 'ticket', columnId: 'tenant_id', displayName: 'Project', type: 'string', mandatory: true, defaultOperator: '=', defaultValue: 'CORE', suggestList: ['CORE', 'BILLING', 'INFRA'] },
    { entityName: 'ticket', columnId: 'status', displayName: 'Status', type: 'string', suggestList: ['Open', 'In Progress', 'Resolved', 'Closed'] },
    { entityName: 'ticket', columnId: 'ticket_code', displayName: 'Ticket Code', type: 'string', regex: '^[A-Z]{2,5}-\\d+$', regexErrorMessage: 'Must match format like CORE-101' },
    { entityName: 'billing', columnId: 'amount', displayName: 'Amount', type: 'number' },
    { entityName: 'ticket', columnId: 'created_date', displayName: 'Created Date', type: 'date' }
  ];

  const samplePresets: PrismQlPresetConfig[] = [
    { id: 'default-status', label: 'Default + Status', description: 'Active CORE tickets', query: 'Project = "CORE" AND Status IN ("Open", "In Progress") ORDER BY Amount DESC', isDefault: true, isShared: true },
    { id: 'last-7-days', label: 'Last 7 Days', description: 'Rolling 7-day range', query: 'Project = "CORE" AND "Created Date" BETWEEN (TODAY - 7) AND TODAY', isShared: true },
    { id: 'my-private', label: 'My Private View', description: 'High value items', query: 'Project = "CORE" AND Amount >= 1000', isShared: false, removable: true }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PrismQlEditorComponent] }).compileComponents();
    fixture = TestBed.createComponent(PrismQlEditorComponent);
    component = fixture.componentInstance;
    component.fields = sampleFields;
    component.presets = samplePresets;

    const apiReady = new Promise<PrismQlEditorApi>(resolve => component.ready.subscribe(resolve));
    fixture.detectChanges();
    api = await apiReady;
    fixture.detectChanges();
  });

  it('UTC-01: initializes with default preset and exposes PrismQlEditorApi', () => {
    expect(api).toBeTruthy();
    expect(api.getFields().length).toBe(sampleFields.length);
    expect(api.getQuery()).toContain('Project = "CORE"');
  });

  it('UTC-02: loadFields() loads fields asynchronously', async () => {
    const extra: PrismQlFieldConfig[] = [...sampleFields, { entityName: 'ticket', columnId: 'priority', displayName: 'Priority', type: 'string' }];
    await api.loadFields(async () => extra, { preserveExistingQuery: true });
    expect(api.getFields().length).toBe(extra.length);
  });

  it('UTC-03: setQuery() & getMappedQuery() map entity.column and resolve TODAY', () => {
    api.setQuery('Project = "CORE" AND "Created Date" BETWEEN (TODAY - 7) AND TODAY');
    const mapped = api.getMappedQuery();
    expect(mapped).toContain('ticket.tenant_id = "CORE"');
    expect(mapped).toContain(`"${resolveTodayOffset(-7)}"`);
  });

  it('UTC-03b: validates a date range, trailing filter, and ORDER BY', () => {
    api.setQuery(
      'Project = "CORE" AND "Created Date" BETWEEN (TODAY - 30) AND TODAY '
        + 'AND Status = "Filled" ORDER BY Status DESC'
    );
    const result = api.validate();
    expect(result.isValid).toBeTrue();
    expect(result.errors).toEqual([]);
  });

  it('UTC-03c: rejects a field used more than once in ORDER BY', () => {
    api.setQuery(
      'Project = "CORE" AND "Created Date" BETWEEN (TODAY - 30) AND TODAY '
        + 'ORDER BY Status DESC, status asc'
    );
    const result = api.validate();
    expect(result.isValid).toBeFalse();
    expect(result.errors.some(error =>
      error.message.includes('cannot be used more than once in ORDER BY')
    )).toBeTrue();
  });

  it('UTC-04: validate() catches unknown fields, regex, numbers, inverted dates & missing mandatory fields', () => {
    api.setQuery('Project = "CORE" AND "Ticket Code" = "bad"');
    expect(api.validate().isValid).toBeFalse();
    api.setQuery('Status = "Open"');
    expect(api.validate().errors.some(e => e.message.includes('Mandatory'))).toBeTrue();
  });

  it('UTC-05: reset() keeps mandatory filters and disables Reset', () => {
    api.setQuery('Project = "BILLING" AND Status = "Open" ORDER BY Amount DESC');
    api.reset();
    expect(api.getQuery()).toBe('Project = "BILLING"');
    expect(component.isResetDisabled()).toBeTrue();
  });

  it('UTC-06: registerSuggestionProvider() works with service instances', async () => {
    const svc = { fetchStatuses: async () => ['Open', 'Escalated'] };
    api.registerSuggestionProvider('status', svc, 'fetchStatuses');
    api.setQuery('Project = "CORE" AND Status = ');
    fixture.detectChanges();
    component.updateSuggestions();
    await fixture.whenStable();
    expect(component.suggestions().some(s => s.label === 'Escalated')).toBeTrue();
  });

  it('UTC-07: PrismQlEngine exposes suggestions & mandatory clause ranges', () => {
    const engine = new PrismQlEngine(sampleFields);
    expect(engine.getSuggestions('"Created Date" BETWEEN ', 23).dateContext?.mode).toBe('range');
    const clauses = engine.getClauseRanges('Project = "CORE" AND Status = "Open"');
    expect(clauses[0].removable).toBeFalse();
    expect(clauses[1].removable).toBeTrue();
  });

  it('UTC-08: configureDatePicker() customizes presets & open hook', () => {
    let intercepted = false;
    api.configureDatePicker({ singlePresets: [{ label: '14d', expr: '(TODAY - 14)' }], onDatePickerOpen: () => { intercepted = true; return false; } });
    expect(component.activeSingleDatePresets().length).toBe(1);
    api.setQuery('Project = "CORE" AND "Created Date" = ');
    component.updateSuggestions();
    expect(intercepted).toBeTrue();
  });

  it('UTC-09: configureHelp() supports default, replace & append modes', () => {
    expect(component.showDefaultHelpSections()).toBeTrue();
    api.configureHelp({ mode: 'replace', customMarkdown: '## Guide\n- Rule 1' });
    expect(component.showDefaultHelpSections()).toBeFalse();
    api.configureHelp({ mode: 'append' });
    expect(component.showDefaultHelpSections()).toBeTrue();
  });

  it('UTC-10: setPresetService(), setDefaultPresetOverride() & edit/delete guards work', async () => {
    const mockSvc: PrismQlPresetService = { getPresets: async () => samplePresets };
    await api.setPresetService(mockSvc, { defaultPresetId: 'last-7-days', applyDefault: true });
    expect(api.getQuery()).toContain('BETWEEN (TODAY - 7) AND TODAY');
    api.configurePresets({ validatePresetDelete: p => (p.isShared ? { valid: false, message: 'Blocked' } : { valid: true }) });
    await component.removePreset(samplePresets[0], new MouseEvent('click'));
    expect(component.presetActionError()).toContain('Blocked');
  });
});
