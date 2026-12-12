import { Injectable } from '@angular/core';
import { PrismQlPresetConfig, PrismQlPresetService } from '@prismql/angular';

@Injectable({ providedIn: 'root' })
export class PresetStorageService implements PrismQlPresetService {
  private readonly storageKey = 'prismql_demo_presets_v1';

  private readonly seedPresets: PrismQlPresetConfig[] = [
    {
      id: 'default-status',
      label: 'Default + Status',
      description: 'Active CORE tickets sorted by highest amount',
      query: 'Project = "CORE" AND Status IN ("Open", "In Progress") ORDER BY Amount DESC',
      isDefault: true,
      isShared: true
    },
    {
      id: 'last-7-days',
      label: 'Last 7 Days',
      description: 'Rolling 7-day window using TODAY',
      query: 'Project = "CORE" AND "Created Date" BETWEEN (TODAY - 7) AND TODAY ORDER BY "Created Date" DESC',
      isShared: true
    },
    {
      id: 'my-private',
      label: 'My High-Value View',
      description: 'Private personal filter over $1,000',
      query: 'Project = "CORE" AND Amount >= 1000',
      isShared: false,
      removable: true
    }
  ];

  async getPresets(): Promise<PrismQlPresetConfig[]> {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PrismQlPresetConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage restrictions
    }
    return [...this.seedPresets];
  }

  async savePreset(preset: PrismQlPresetConfig): Promise<PrismQlPresetConfig> {
    const list = await this.getPresets();
    const saved: PrismQlPresetConfig = {
      ...preset,
      id: preset.id || `preset-${Date.now()}`,
      removable: true, 
    };
    const base = saved.isDefault ? list.map(p => ({ ...p, isDefault: false })) : list;
    this.persist([...base, saved]);
    return saved;
  }

  async updatePreset(preset: PrismQlPresetConfig): Promise<PrismQlPresetConfig> {
    const list = await this.getPresets();
    const updated = preset.isDefault
      ? list.map(p => ({ ...p, isDefault: p.id === preset.id }))
      : list.map(p => p.id === preset.id ? preset : p);
    this.persist(updated);
    return preset;
  }

  async deletePreset(id: string): Promise<void> {
    const list = await this.getPresets();
    this.persist(list.filter(p => p.id !== id));
  }

  async setDefaultPreset(id: string): Promise<void> {
    const list = await this.getPresets();
    this.persist(list.map(p => ({ ...p, isDefault: p.id === id })));
  }

  private persist(list: PrismQlPresetConfig[]): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(list));
    } catch {
      // Ignore storage restrictions
    }
  }
}
