import { Component, signal } from '@angular/core';
import { DecimalPipe, JsonPipe } from '@angular/common';
import {
  PrismQlEditorApi,
  PrismQlEditorComponent,
  PrismQlFieldConfig,
  PrismQlPresetConfig,
  PrismQlPresetPlacement
} from '@prismql/angular';
import { PresetApiService } from './preset-api.service';

interface User {
  id: string;
  name: string;
  initials: string;
  role: string;
}

interface Trade {
  id: number;
  symbol: string;
  side: string;
  status: string;
  quantity: number;
  price: number;
  exchange: string;
  strategy: string;
  tradeDate: string;
  account: string;
  commentText: string;
  descriptionText: string;
}

interface UserAddress {
  id: string;
  line1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

interface UserDirectoryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  departmentId: string;
  departmentName: string;
  departmentCode: string;
  addresses: UserAddress[];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [PrismQlEditorComponent, DecimalPipe, JsonPipe],
  templateUrl: './app.component.html',
})
export class AppComponent {
  readonly placements: PrismQlPresetPlacement[] = ['right', 'left', 'top', 'bottom'];
  readonly theme = signal<'light' | 'dark' | 'emerald'>('light');
  readonly presetPlacement = signal<PrismQlPresetPlacement>('right');
  readonly users = signal<User[]>([]);
  readonly currentUser = signal<User | null>(null);
  readonly fields = signal<PrismQlFieldConfig[]>([]);
  readonly trades = signal<Trade[]>([]);
  readonly userFields = signal<PrismQlFieldConfig[]>([]);
  readonly rawQuery = signal('');
  readonly mappedQuery = signal('');
  readonly jpqlWhere = signal('');
  readonly jpqlOrderBy = signal('');
  readonly userMappedQuery = signal('');
  readonly userJpqlWhere = signal('');
  readonly userJpqlOrderBy = signal('');
  readonly userHql = signal('');
  readonly userParameters = signal<Record<string, unknown>>({});
  readonly serverMessage = signal('Loading trading desk...');
  readonly helpVisible = signal(true);
  readonly customButtons = signal(false);
  readonly activeScreen = signal<'trades' | 'users'>('trades');
  readonly userDirectory = signal<UserDirectoryRecord[]>([]);
  readonly userDirectoryQuery = signal('');
  readonly userDirectoryLoading = signal(false);

  private api?: PrismQlEditorApi;
  private userApi?: PrismQlEditorApi;

  constructor(readonly presetService: PresetApiService) {}

  async ngOnInit(): Promise<void> {
    const [users, fields, userFields, presetResponse, userDirectory] = await Promise.all([
      fetch('/api/users').then(response => response.json()) as Promise<User[]>,
      fetch('/api/fields').then(response => response.json()) as Promise<PrismQlFieldConfig[]>,
      fetch('/api/user-directory/fields').then(response => response.json()) as Promise<PrismQlFieldConfig[]>,
      fetch('/api/trades/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '' })
      }).then(response => response.json()) as Promise<{ trades: Trade[] }>,
      fetch('/api/user-directory').then(response => response.json()) as Promise<UserDirectoryRecord[]>
    ]);
    this.users.set(users);
    this.fields.set(fields);
    this.userFields.set(userFields);
    this.trades.set(presetResponse.trades);
    this.userDirectory.set(userDirectory);
    this.currentUser.set(users[0]);
    this.presetService.setUser(users[0].id);
  }

  async onReady(api: PrismQlEditorApi): Promise<void> {
    this.api = api;
    await api.loadFields(this.fields(), { resetQueryToDefaults: true });

    api.registerSuggestionProvider('status', async (_field, term) => {
      const response = await fetch(`/api/suggestions/status?q=${encodeURIComponent(term)}`);
      return response.json();
    });
    api.registerSuggestionProvider('symbol', async (_field, term) => {
      const response = await fetch(`/api/suggestions/symbol?q=${encodeURIComponent(term)}`);
      return response.json();
    });
    api.registerSuggestionProvider('strategy', async (_field, term) => {
      const response = await fetch(`/api/suggestions/strategy?q=${encodeURIComponent(term)}`);
      return response.json();
    });

    api.configureDatePicker({
      showCalendar: true,
      showTodayOffset: true,
      showQuickPresets: true,
      minDate: '2024-01-01',
      maxDate: '2028-12-31',
      singlePresets: [
        { label: 'TODAY', expr: 'TODAY' },
        { label: '7 Days Ago', expr: '(TODAY - 7)' }
      ],
      rangePresets: [
        { label: 'Last 7 Days', expr: '(TODAY - 7) AND TODAY' },
        { label: 'Last 30 Days', expr: '(TODAY - 30) AND TODAY' }
      ]
    });

    api.configureHelp({
      visible: true,
      title: 'Trading Desk Query Guide',
      mode: 'append',
      customMarkdown: [
        '## Trading Rules',
        '- Use `Account = "CORE"` to scope an account.',
        '- Use `Trade Date BETWEEN (TODAY - 7) AND TODAY` for rolling windows.',
        '- Shared presets are visible to every dummy user.',
        '- Only the preset creator can edit, share, or delete it.'
      ].join('\n')
    });

    api.configurePresets({
      visible: true,
      placement: this.presetPlacement(),
      allowSave: true,
      allowEdit: true,
      allowDelete: true,
      allowSetDefault: true,
      allowShare: true,
      minNameLength: 2,
      maxNameLength: 60,
      allowDuplicateNames: false,
      validatePresetSave: draft => {
        if (draft.label.toLowerCase().includes('temporary')) {
          return { valid: false, message: 'Preset names cannot include "temporary".' };
        }
        return { valid: true };
      },
      validatePresetEdit: preset => this.creatorPermission(preset),
      validatePresetDelete: preset => this.creatorPermission(preset)
    });

    await api.setPresetService(this.presetService, { applyDefault: true });
    this.serverMessage.set('PrismQL editor ready with server-side field metadata.');
  }

  onQueryChange(): void {
    if (!this.api) return;
    this.rawQuery.set(this.api.getQuery());
    this.mappedQuery.set(this.api.getMappedQuery());
  }

  async onSearch(mapped: string): Promise<void> {
    this.mappedQuery.set(mapped);
    const response = await fetch('/api/trades/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': this.currentUser()?.id ?? 'alice' },
      body: JSON.stringify({ query: this.api?.getQuery() ?? '' })
    });
    const body = await response.json();
    if (!response.ok) {
      this.serverMessage.set(body.detail ?? body.message ?? 'The server rejected the query.');
      return;
    }
    this.trades.set(body.trades);
    this.jpqlWhere.set(body.jpqlWhere || '');
    this.jpqlOrderBy.set(body.jpqlOrderBy || '');
    this.serverMessage.set(`${body.trades.length} trade(s) matched. Server mapped: ${body.mappedQuery}`);
  }

  async onUserEditorReady(api: PrismQlEditorApi): Promise<void> {
    this.userApi = api;
    await api.loadFields(this.userFields(), { resetQueryToDefaults: true });
    api.configureHelp({
      visible: true,
      title: 'User Directory Query Guide',
      customMarkdown: [
        'Search across users, departments, and addresses.',
        'Example: `Department = "Trading" AND City = "New York"`',
        'Use `~` for partial text matches, such as `Email ~ "@example.com"`.',
        'The same save, edit, delete, default, and sharing preset controls are available.'
      ].join('\n')
    });
    api.configurePresets({
      visible: true,
      placement: this.presetPlacement(),
      allowSave: true,
      allowEdit: true,
      allowDelete: true,
      allowSetDefault: true,
      allowShare: true,
      minNameLength: 2,
      maxNameLength: 60,
      allowDuplicateNames: false
    });
    await api.setPresetService(this.presetService, { applyDefault: false });
  }

  async onUserSearch(mapped: string): Promise<void> {
    const response = await fetch('/api/user-directory/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': this.currentUser()?.id ?? 'alice' },
      body: JSON.stringify({ query: this.userApi?.getQuery() ?? '' })
    });
    const body = await response.json();
    if (!response.ok) {
      this.serverMessage.set(body.detail ?? body.message ?? 'The server rejected the user query.');
      return;
    }
    this.userDirectory.set(body.users);
    this.userMappedQuery.set(body.mappedQuery || '');
    this.userJpqlWhere.set(body.jpqlWhere || '');
    this.userJpqlOrderBy.set(body.jpqlOrderBy || '');
    this.userHql.set(body.hql || '');
    this.userParameters.set(body.parameters || {});
    this.serverMessage.set(`${body.users.length} user(s) matched. Server mapped: ${body.mappedQuery}`);
  }

  async switchUser(user: User): Promise<void> {
    this.currentUser.set(user);
    this.presetService.setUser(user.id);
    await this.api?.setPresetService(this.presetService, { applyDefault: true });
    await this.userApi?.setPresetService(this.presetService, { applyDefault: false });
    this.serverMessage.set(`Switched to ${user.name}. Private and shared presets reloaded.`);
  }

  setPresetPlacement(position: PrismQlPresetPlacement): void {
    this.presetPlacement.set(position);
    this.api?.configurePresets({ placement: position });
  }

  toggleHelp(): void {
    const visible = !this.helpVisible();
    this.helpVisible.set(visible);
    this.api?.configureHelp({ visible });
  }

  toggleCustomButtons(): void {
    const custom = !this.customButtons();
    this.customButtons.set(custom);
    if (custom) {
      this.api?.configureButtons({
        help: { label: 'Guide', buttonStyle: { background: '#eef2ff', color: '#4338ca' } },
        reset: { label: 'Clear', buttonStyle: { background: '#fff1f2', color: '#be123c' } },
        search: { label: 'Execute', buttonStyle: { background: '#059669', color: '#ffffff' } },
        presetsDropdown: { label: 'Views', buttonStyle: { background: '#fffbeb', color: '#92400e' } },
        savePreset: { label: 'Save View', buttonStyle: { background: '#0f172a', color: '#ffffff' } }
      });
    } else {
      this.api?.configureButtons({
        help: { label: undefined, buttonStyle: undefined },
        reset: { label: 'Reset', buttonStyle: undefined },
        search: { label: 'Search', buttonStyle: undefined },
        presetsDropdown: { label: undefined, buttonStyle: undefined },
        savePreset: { label: undefined, buttonStyle: undefined }
      });
    }
  }

  insertExample(): void {
    this.api?.setQuery(
      'Account = "CORE" AND Trade Date BETWEEN (TODAY - 30) AND TODAY AND Status = "Filled" ORDER BY Price DESC'
    );
  }

  onPresetApplied(preset: PrismQlPresetConfig): void {
    this.serverMessage.set(`Applied preset "${preset.label}"${preset.isShared ? ' (Shared)' : ''}.`);
  }

  onPresetSaved(preset: PrismQlPresetConfig): void {
    this.serverMessage.set(`Preset "${preset.label}" saved successfully.`);
  }

  onPresetUpdated(preset: PrismQlPresetConfig): void {
    this.serverMessage.set(`Preset "${preset.label}" updated successfully.`);
  }

  onPresetDeleted(preset: PrismQlPresetConfig): void {
    this.serverMessage.set(`Preset "${preset.label}" deleted successfully.`);
  }

  onPresetActionFailed(event: { operation: 'save' | 'update' | 'delete' | 'setDefault'; message: string }): void {
    this.serverMessage.set(event.message);
  }

  setActiveScreen(screen: 'trades' | 'users'): void {
    this.activeScreen.set(screen);
  }

  async searchUserDirectory(): Promise<void> {
    this.userDirectoryLoading.set(true);
    try {
      const params = new URLSearchParams({ q: this.userDirectoryQuery() });
      const response = await fetch(`/api/user-directory?${params}`);
      if (!response.ok) throw new Error('User directory search failed.');
      this.userDirectory.set(await response.json() as UserDirectoryRecord[]);
    } catch (error) {
      this.serverMessage.set(error instanceof Error ? error.message : 'User directory search failed.');
    } finally {
      this.userDirectoryLoading.set(false);
    }
  }

  onUserDirectoryQueryInput(event: Event): void {
    this.userDirectoryQuery.set((event.target as HTMLInputElement).value);
  }

  private creatorPermission(preset: PrismQlPresetConfig): { valid: boolean; message?: string } {
    const currentId = this.currentUser()?.id;
    const ownerId = (preset as PrismQlPresetConfig & { ownerId?: string }).ownerId;
    if (ownerId && ownerId !== currentId) {
      return { valid: false, message: 'Only the preset creator can edit or delete this preset.' };
    }
    return { valid: true };
  }
}
