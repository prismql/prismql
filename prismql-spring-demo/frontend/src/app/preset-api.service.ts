import { Injectable } from '@angular/core';
import { PrismQlPresetConfig, PrismQlPresetService } from '@prismql/angular';

@Injectable({ providedIn: 'root' })
export class PresetApiService implements PrismQlPresetService {
  userId = 'alice';

  async getPresets(): Promise<PrismQlPresetConfig[]> {
    const response = await fetch('/api/presets', { headers: this.headers() });
    if (!response.ok) throw new Error(await this.error(response));
    return response.json();
  }

  async savePreset(preset: PrismQlPresetConfig): Promise<PrismQlPresetConfig> {
    const response = await fetch('/api/presets', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        label: preset.label,
        description: preset.description,
        query: preset.query,
        isShared: preset.isShared,
        isDefault: preset.isDefault
      })
    });
    if (!response.ok) throw new Error(await this.error(response));
    return response.json();
  }

  async updatePreset(preset: PrismQlPresetConfig): Promise<PrismQlPresetConfig> {
    const response = await fetch(`/api/presets/${preset.id}`, {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify({
        label: preset.label,
        description: preset.description,
        query: preset.query,
        isShared: preset.isShared,
        isDefault: preset.isDefault
      })
    });
    if (!response.ok) throw new Error(await this.error(response));
    return response.json();
  }

  async deletePreset(id: string): Promise<void> {
    const response = await fetch(`/api/presets/${id}`, {
      method: 'DELETE',
      headers: this.headers()
    });
    if (!response.ok) throw new Error(await this.error(response));
  }

  async setDefaultPreset(id: string): Promise<void> {
    const response = await fetch(`/api/presets/${id}/default`, {
      method: 'POST',
      headers: this.headers()
    });
    if (!response.ok) throw new Error(await this.error(response));
  }

  setUser(userId: string): void {
    this.userId = userId;
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'X-User-Id': this.userId
    };
  }

  private async error(response: Response): Promise<string> {
    const body = await response.text();
    return body || `Server error ${response.status}`;
  }
}
