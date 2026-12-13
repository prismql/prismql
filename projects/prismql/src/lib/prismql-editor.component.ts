import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  TemplateRef,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { PrismQlEngine } from './prismql-engine';
import {
  DEFAULT_PRISMQL_HELP_SECTIONS,
  DEFAULT_RANGE_DATE_PRESETS,
  DEFAULT_SINGLE_DATE_PRESETS,
  PrismQlButtonsConfig,
  PrismQlClauseRange,
  PrismQlDatePickerConfig,
  PrismQlDatePickerContext,
  PrismQlEditorApi,
  PrismQlFieldConfig,
  PrismQlHelpConfig,
  PrismQlLoadSuggestionsFn,
  PrismQlPresetConfig,
  PrismQlPresetControlsConfig,
  PrismQlPresetService,
  PrismQlSuggestion,
  PrismQlSuggestionProvider,
  isFieldMandatory,
  renderPrismQlMarkdown,
  resolveTodayOffset
} from './prismql.models';

@Component({
  selector: 'prismql-editor',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="prismql-host">
      <div [class]="layoutWrapperClass()">
        <div [class]="!isValid() && query().trim().length > 0 ? 'prismql-input-shell prismql-input-shell--error' : 'prismql-input-shell'">
          <span
            [class]="!query().trim() ? 'prismql-status prismql-status--empty' : isValid() ? 'prismql-status prismql-status--valid' : 'prismql-status prismql-status--error'"
            [title]="isValid() ? 'Valid PrismQL syntax' : 'Syntax or validation error'"
          >
            {{ !query().trim() ? '○' : isValid() ? '✓' : '✕' }}
          </span>

          <div
            #editorStack
            class="prismql-stack"
            (mousemove)="onWrappedEditorMouseMove($event)"
            (mouseleave)="hoveredClause.set(null)"
          >
            <div #backdrop class="prismql-backdrop" [innerHTML]="highlightedHtml()" aria-hidden="true"></div>
            <textarea
              #queryInput
              rows="1"
              class="prismql-input"
              [placeholder]="placeholder"
              [value]="query()"
              (input)="onTextareaInput($event)"
              (click)="updateSuggestions()"
              (keydown)="onKeyDown($event)"
              (blur)="onBlur()"
              autocomplete="off"
              spellcheck="false"
            ></textarea>

            @if (hoveredClause(); as hc) {
              <button
                type="button"
                class="prismql-remove-btn"
                [style.left.px]="hc.left"
                [style.top.px]="hc.top"
                [title]="'Remove ' + hc.clause.fieldDisplayName + ' filter'"
                (mousedown)="removeClause(hc.clause, $event)"
              >
                ×
              </button>
            }
          </div>

          @if (effectiveHelpConfig().visible !== false && effectiveButtonsConfig().help?.visible !== false) {
            <button
              type="button"
              (click)="toggleHelp($event)"
              [title]="effectiveButtonsConfig().help?.tooltip || effectiveHelpConfig().buttonTooltip || 'PrismQL syntax help'"
              [attr.aria-label]="effectiveButtonsConfig().help?.ariaLabel || 'PrismQL syntax help'"
              [style]="effectiveButtonsConfig().help?.buttonStyle || null"
              [class]="(showHelp() ? 'prismql-help-btn prismql-help-btn--active' : 'prismql-help-btn') + ' ' + (effectiveButtonsConfig().help?.buttonClass || '')"
            >
              @if (helpButtonTemplate) {
                <ng-container *ngTemplateOutlet="helpButtonTemplate"></ng-container>
              } @else {
                @if (effectiveButtonsConfig().help?.iconUrl && effectiveButtonsConfig().help?.iconPosition !== 'right') {
                  <img [src]="effectiveButtonsConfig().help?.iconUrl" [alt]="effectiveButtonsConfig().help?.iconAlt || 'Help'" class="prismql-btn-icon" [style]="effectiveButtonsConfig().help?.iconStyle || null" />
                }
                @if (effectiveButtonsConfig().help?.label) {
                  <span>{{ effectiveButtonsConfig().help?.label }}</span>
                } @else if (!effectiveButtonsConfig().help?.hideDefaultIcon && !effectiveButtonsConfig().help?.iconUrl) {
                  <span>?</span>
                }
                @if (effectiveButtonsConfig().help?.iconUrl && effectiveButtonsConfig().help?.iconPosition === 'right') {
                  <img [src]="effectiveButtonsConfig().help?.iconUrl" [alt]="effectiveButtonsConfig().help?.iconAlt || 'Help'" class="prismql-btn-icon" [style]="effectiveButtonsConfig().help?.iconStyle || null" />
                }
              }
            </button>
          }

          @if (effectiveButtonsConfig().reset?.visible !== false) {
            <button
              type="button"
              [disabled]="isResetDisabled()"
              (click)="resetToMandatory()"
              [style]="effectiveButtonsConfig().reset?.buttonStyle || null"
              [class]="'prismql-reset-btn ' + (effectiveButtonsConfig().reset?.buttonClass || '')"
              [title]="effectiveButtonsConfig().reset?.tooltip || (isResetDisabled() ? 'Only mandatory filters are present' : 'Remove non-mandatory filters')"
            >
              @if (resetButtonTemplate) {
                <ng-container *ngTemplateOutlet="resetButtonTemplate"></ng-container>
              } @else {
                @if (effectiveButtonsConfig().reset?.iconUrl && effectiveButtonsConfig().reset?.iconPosition !== 'right') {
                  <img [src]="effectiveButtonsConfig().reset?.iconUrl" [alt]="effectiveButtonsConfig().reset?.iconAlt || 'Reset'" class="prismql-btn-icon" [style]="effectiveButtonsConfig().reset?.iconStyle || null" />
                }
                <span>{{ effectiveButtonsConfig().reset?.label ?? 'Reset' }}</span>
                @if (effectiveButtonsConfig().reset?.iconUrl && effectiveButtonsConfig().reset?.iconPosition === 'right') {
                  <img [src]="effectiveButtonsConfig().reset?.iconUrl" [alt]="effectiveButtonsConfig().reset?.iconAlt || 'Reset'" class="prismql-btn-icon" [style]="effectiveButtonsConfig().reset?.iconStyle || null" />
                }
              }
            </button>
          }

          @if (effectiveButtonsConfig().search?.visible !== false) {
            <button
              type="button"
              [disabled]="!isValid()"
              (click)="submitQuery()"
              [style]="effectiveButtonsConfig().search?.buttonStyle || null"
              [class]="'prismql-search-btn ' + (effectiveButtonsConfig().search?.buttonClass || '')"
              [title]="effectiveButtonsConfig().search?.tooltip || 'Run search'"
            >
              @if (searchButtonTemplate) {
                <ng-container *ngTemplateOutlet="searchButtonTemplate"></ng-container>
              } @else {
                @if (effectiveButtonsConfig().search?.iconUrl && effectiveButtonsConfig().search?.iconPosition !== 'right') {
                  <img [src]="effectiveButtonsConfig().search?.iconUrl" [alt]="effectiveButtonsConfig().search?.iconAlt || 'Search'" class="prismql-btn-icon" [style]="effectiveButtonsConfig().search?.iconStyle || null" />
                }
                <span>{{ effectiveButtonsConfig().search?.label ?? 'Search' }}</span>
                @if (effectiveButtonsConfig().search?.iconUrl && effectiveButtonsConfig().search?.iconPosition === 'right') {
                  <img [src]="effectiveButtonsConfig().search?.iconUrl" [alt]="effectiveButtonsConfig().search?.iconAlt || 'Search'" class="prismql-btn-icon" [style]="effectiveButtonsConfig().search?.iconStyle || null" />
                }
              }
            </button>
          }
        </div>

        @if (effectivePresetConfig().visible !== false) {
          <div [class]="presetContainerClass()">
            @if (effectiveButtonsConfig().presetsDropdown?.visible !== false) {
              <div class="prismql-rel">
                <button
                  type="button"
                  (click)="togglePresetsDropdown($event)"
                  [style]="effectiveButtonsConfig().presetsDropdown?.buttonStyle || null"
                  [class]="'prismql-preset-btn ' + (effectiveButtonsConfig().presetsDropdown?.buttonClass || '')"
                  [title]="effectiveButtonsConfig().presetsDropdown?.tooltip || 'Saved query presets'"
                >
                  @if (effectiveButtonsConfig().presetsDropdown?.iconUrl && effectiveButtonsConfig().presetsDropdown?.iconPosition !== 'right') {
                    <img [src]="effectiveButtonsConfig().presetsDropdown?.iconUrl" [alt]="effectiveButtonsConfig().presetsDropdown?.iconAlt || 'Presets'" class="prismql-btn-icon" />
                  } @else if (!effectiveButtonsConfig().presetsDropdown?.hideDefaultIcon && !effectiveButtonsConfig().presetsDropdown?.iconUrl) {
                    <svg class="prismql-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                    </svg>
                  }
                  @if (effectiveButtonsConfig().presetsDropdown?.label || effectivePresetConfig().dropdownLabel) {
                    <span class="prismql-btn-label">{{ effectiveButtonsConfig().presetsDropdown?.label || effectivePresetConfig().dropdownLabel }}</span>
                  }
                  <svg class="prismql-caret-icon" viewBox="0 0 20 20" fill="currentColor">
                    <path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" />
                  </svg>
                  @if (activePreset()) {
                    <span class="prismql-active-dot"></span>
                  }
                </button>

                @if (showPresetsDropdown()) {
                  <div
                    [class]="'prismql-popover prismql-popover--preset ' + (effectivePresetConfig().placement === 'left' ? 'prismql-popover--left' : 'prismql-popover--right')"
                    (mousedown)="keepPopoverOpen($event)"
                  >
                    <div class="prismql-popover-bar">
                      <span class="prismql-popover-kicker">Saved Presets ({{ presetList().length }})</span>
                      <div class="prismql-popover-bar-actions">
                        <span class="prismql-popover-hint">★ = Default</span>
                        <button type="button" (click)="closePopovers()" class="prismql-close-btn prismql-preset-close-btn" aria-label="Close presets" title="Close presets">×</button>
                      </div>
                    </div>
                    @if (presetActionError()) {
                      <div class="prismql-inline-error">{{ presetActionError() }}</div>
                    }
                    <ul class="prismql-preset-list">
                      @for (preset of presetList(); track preset.id) {
                        <li [class]="activePreset()?.id === preset.id ? 'prismql-preset-item prismql-preset-item--active' : 'prismql-preset-item'">
                          <button type="button" (click)="applyPreset(preset)" class="prismql-preset-select">
                            <div class="prismql-preset-meta">
                              <span class="prismql-preset-title">{{ preset.label }}</span>
                              @if (isEffectiveDefaultPreset(preset)) {
                                <span class="prismql-badge prismql-badge--amber">Default</span>
                              }
                              <span [class]="preset.isShared ? 'prismql-badge prismql-badge--indigo' : 'prismql-badge prismql-badge--muted'">
                                {{ preset.isShared ? 'Shared' : 'Private' }}
                              </span>
                            </div>
                            @if (preset.description) {
                              <p class="prismql-preset-desc">{{ preset.description }}</p>
                            }
                            <p class="prismql-preset-query">{{ preset.query }}</p>
                          </button>
                          <div class="prismql-preset-actions">
                            @if (effectivePresetConfig().allowSetDefault !== false) {
                              <button type="button" (click)="setAsDefault(preset.id, $event)" [class]="isEffectiveDefaultPreset(preset) ? 'prismql-icon-action prismql-icon-action--star-on' : 'prismql-icon-action'" title="Set as default">★</button>
                            }
                            @if (effectivePresetConfig().allowEdit !== false) {
                              <button type="button" (click)="startEditPreset(preset, $event)" class="prismql-icon-action" title="Edit preset">✎</button>
                            }
                            @if (effectivePresetConfig().allowDelete !== false) {
                              <button type="button" (click)="removePreset(preset, $event)" class="prismql-icon-action prismql-icon-action--danger" title="Delete preset">×</button>
                            }
                          </div>
                        </li>
                      }
                    </ul>
                  </div>
                }
              </div>
            }

            @if (effectivePresetConfig().allowSave !== false && effectiveButtonsConfig().savePreset?.visible !== false) {
              <div class="prismql-rel">
                <button
                  type="button"
                  (click)="toggleSavePreset($event)"
                  [disabled]="!editingPresetId() && (!isValid() || !query().trim())"
                  [style]="effectiveButtonsConfig().savePreset?.buttonStyle || null"
                  [class]="'prismql-preset-btn ' + (effectiveButtonsConfig().savePreset?.buttonClass || '')"
                  [title]="effectiveButtonsConfig().savePreset?.tooltip || 'Save current query as preset'"
                >
                  @if (effectiveButtonsConfig().savePreset?.iconUrl && effectiveButtonsConfig().savePreset?.iconPosition !== 'right') {
                    <img [src]="effectiveButtonsConfig().savePreset?.iconUrl" [alt]="effectiveButtonsConfig().savePreset?.iconAlt || 'Save'" class="prismql-btn-icon" />
                  } @else if (!effectiveButtonsConfig().savePreset?.hideDefaultIcon && !effectiveButtonsConfig().savePreset?.iconUrl) {
                    <svg class="prismql-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                      <line x1="12" y1="7" x2="12" y2="13"></line>
                      <line x1="9" y1="10" x2="15" y2="10"></line>
                    </svg>
                  }
                  @if (effectiveButtonsConfig().savePreset?.label || effectivePresetConfig().saveButtonLabel) {
                    <span class="prismql-btn-label">{{ effectiveButtonsConfig().savePreset?.label || effectivePresetConfig().saveButtonLabel }}</span>
                  }
                </button>

                @if (showSavePreset()) {
                  <div
                    [class]="'prismql-popover prismql-popover--form ' + (effectivePresetConfig().placement === 'left' ? 'prismql-popover--left' : 'prismql-popover--right')"
                    (mousedown)="keepPopoverOpen($event)"
                  >
                    <div class="prismql-popover-header">
                      <h3 class="prismql-popover-title">{{ editingPresetId() ? 'Edit Preset' : 'Save Query Preset' }}</h3>
                      <button type="button" (click)="cancelSavePreset()" class="prismql-close-btn">✕</button>
                    </div>
                    @if (presetFormError()) {
                      <div class="prismql-form-error">{{ presetFormError() }}</div>
                    }
                    <div class="prismql-form-body">
                      <div class="prismql-field">
                        <label class="prismql-field-label">Preset Name</label>
                        <input type="text" [value]="newPresetLabel()" (input)="onPresetLabelInput($event)" class="prismql-text-input" placeholder="e.g. High-Priority CORE" />
                      </div>
                      <div class="prismql-field">
                        <label class="prismql-field-label">Description</label>
                        <input type="text" [value]="newPresetDescription()" (input)="onPresetDescriptionInput($event)" class="prismql-text-input" placeholder="Short description..." />
                      </div>
                      @if (effectivePresetConfig().allowShare !== false) {
                        <label class="prismql-checkbox-row">
                          <input type="checkbox" class="prismql-checkbox" [checked]="newPresetIsShared()" (change)="onPresetSharedChange($event)" />
                          <span>Share this preset with team (Shared)</span>
                        </label>
                      }
                      <div class="prismql-form-footer">
                        <button type="button" (click)="cancelSavePreset()" class="prismql-reset-btn">Cancel</button>
                        <button type="button" (click)="saveCurrentAsPreset()" class="prismql-search-btn">Save</button>
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }
      </div>

      @if (showDropdown() && !datePickerCtx() && suggestions().length > 0) {
        <ul class="prismql-popover prismql-suggestions">
          @for (item of suggestions(); track item.label + item.category; let i = $index) {
            <li [class]="i === activeIndex() ? 'prismql-suggestion-item prismql-suggestion-item--active' : 'prismql-suggestion-item'" (mousedown)="selectSuggestion(item, $event)">
              <span class="prismql-suggestion-label">{{ item.label }}</span>
              <span class="prismql-suggestion-tag">{{ item.detail || item.category }}</span>
            </li>
          }
        </ul>
      }

      @if (showDropdown() && datePickerCtx(); as dctx) {
        <div class="prismql-popover prismql-date-popover" (mousedown)="keepPopoverOpen($event)">
          <div class="prismql-popover-header">
            <div>
              <h3 class="prismql-popover-title">{{ dctx.mode === 'range' ? 'Select Date Range (BETWEEN)' : 'Select Date Value' }}</h3>
              <p class="prismql-popover-subtitle">Field: <span class="prismql-mono-accent">{{ dctx.field.displayName }}</span></p>
            </div>
            <button type="button" (click)="closePopovers()" class="prismql-close-btn">Esc</button>
          </div>

          @if (dctx.mode === 'single') {
            <div class="prismql-date-body">
              @if (effectiveDatePickerConfig().showQuickPresets !== false) {
                <div class="prismql-chip-row">
                  @for (opt of activeSingleDatePresets(); track opt.label) {
                    <button type="button" (click)="insertDateExpr(opt.expr)" class="prismql-date-chip">{{ opt.label }}</button>
                  }
                </div>
              }
              <div class="prismql-two-col">
                @if (effectiveDatePickerConfig().showCalendar !== false) {
                  <div class="prismql-card">
                    <label class="prismql-field-label">Calendar Date</label>
                    <div class="prismql-inline-row">
                      <input type="date" [attr.min]="effectiveDatePickerConfig().minDate || null" [attr.max]="effectiveDatePickerConfig().maxDate || null" [value]="singleCalendarDate()" (input)="onSingleCalendarDateInput($event)" class="prismql-text-input prismql-mono" />
                      <button type="button" (click)="applySingleCalendarDate()" class="prismql-search-btn prismql-btn-sm">Use</button>
                    </div>
                  </div>
                }
                @if (effectiveDatePickerConfig().showTodayOffset !== false) {
                  <div class="prismql-card">
                    <label class="prismql-field-label">TODAY ± Days</label>
                    <div class="prismql-inline-row">
                      <span class="prismql-today-tag">TODAY</span>
                      <select [value]="singleOffsetSign()" (change)="onSingleOffsetSignChange($event)" class="prismql-select prismql-mono">
                        <option value="-">-</option>
                        <option value="+">+</option>
                      </select>
                      <input type="number" min="0" [value]="'' + singleOffsetDays()" (input)="onSingleOffsetDaysInput($event)" class="prismql-num-input prismql-mono" />
                      <button type="button" (click)="applySingleTodayOffset()" class="prismql-accent-btn prismql-btn-sm">Use</button>
                    </div>
                    <p class="prismql-resolved-note">Resolves to <span class="prismql-mono">{{ singleOffsetPreview() }}</span></p>
                  </div>
                }
              </div>
            </div>
          } @else {
            <div class="prismql-date-body">
              @if (effectiveDatePickerConfig().showQuickPresets !== false) {
                <div class="prismql-chip-row">
                  @for (opt of activeRangeDatePresets(); track opt.label) {
                    <button type="button" (click)="insertDateExpr(opt.expr)" class="prismql-date-chip">{{ opt.label }}</button>
                  }
                </div>
              }
              @if (effectiveDatePickerConfig().showCalendar !== false || effectiveDatePickerConfig().showTodayOffset !== false) {
                <div class="prismql-card">
                  <label class="prismql-field-label">Date Range (Mix Calendar &amp; TODAY ± N)</label>
                  <div class="prismql-two-col">
                    <div class="prismql-field">
                      <div class="prismql-mode-head">
                        <label class="prismql-resolved-note">Start Date</label>
                        @if (effectiveDatePickerConfig().showCalendar !== false && effectiveDatePickerConfig().showTodayOffset !== false) {
                          <div class="prismql-mode-toggle">
                            <button type="button" (click)="rangeStartMode.set('calendar')" [class]="effectiveRangeStartMode() === 'calendar' ? 'prismql-mode-btn prismql-mode-btn--active' : 'prismql-mode-btn'">Calendar</button>
                            <button type="button" (click)="rangeStartMode.set('today')" [class]="effectiveRangeStartMode() === 'today' ? 'prismql-mode-btn prismql-mode-btn--active' : 'prismql-mode-btn'">TODAY ± N</button>
                          </div>
                        }
                      </div>
                      @if (effectiveRangeStartMode() === 'calendar') {
                        <input type="date" [attr.min]="effectiveDatePickerConfig().minDate || null" [attr.max]="effectiveDatePickerConfig().maxDate || null" [value]="rangeStartDate()" (input)="onRangeStartDateInput($event)" class="prismql-text-input prismql-mono" />
                      } @else {
                        <div class="prismql-inline-row">
                          <span class="prismql-today-tag">TODAY</span>
                          <select [value]="rangeStartSign()" (change)="onRangeStartSignChange($event)" class="prismql-select prismql-mono">
                            <option value="-">-</option>
                            <option value="+">+</option>
                          </select>
                          <input type="number" min="0" [value]="'' + rangeStartDays()" (input)="onRangeStartDaysInput($event)" class="prismql-num-input prismql-mono" />
                        </div>
                        <p class="prismql-resolved-note">Resolves to <span class="prismql-mono">{{ rangeStartOffsetPreview() }}</span></p>
                      }
                    </div>
                    <div class="prismql-field">
                      <div class="prismql-mode-head">
                        <label class="prismql-resolved-note">End Date</label>
                        @if (effectiveDatePickerConfig().showCalendar !== false && effectiveDatePickerConfig().showTodayOffset !== false) {
                          <div class="prismql-mode-toggle">
                            <button type="button" (click)="rangeEndMode.set('calendar')" [class]="effectiveRangeEndMode() === 'calendar' ? 'prismql-mode-btn prismql-mode-btn--active' : 'prismql-mode-btn'">Calendar</button>
                            <button type="button" (click)="rangeEndMode.set('today')" [class]="effectiveRangeEndMode() === 'today' ? 'prismql-mode-btn prismql-mode-btn--active' : 'prismql-mode-btn'">TODAY ± N</button>
                          </div>
                        }
                      </div>
                      @if (effectiveRangeEndMode() === 'calendar') {
                        <input type="date" [attr.min]="effectiveDatePickerConfig().minDate || null" [attr.max]="effectiveDatePickerConfig().maxDate || null" [value]="rangeEndDate()" (input)="onRangeEndDateInput($event)" class="prismql-text-input prismql-mono" />
                      } @else {
                        <div class="prismql-inline-row">
                          <span class="prismql-today-tag">TODAY</span>
                          <select [value]="rangeEndSign()" (change)="onRangeEndSignChange($event)" class="prismql-select prismql-mono">
                            <option value="-">-</option>
                            <option value="+">+</option>
                          </select>
                          <input type="number" min="0" [value]="'' + rangeEndDays()" (input)="onRangeEndDaysInput($event)" class="prismql-num-input prismql-mono" />
                        </div>
                        <p class="prismql-resolved-note">Resolves to <span class="prismql-mono">{{ rangeEndOffsetPreview() }}</span></p>
                      }
                    </div>
                  </div>
                  <div class="prismql-range-preview prismql-mono">{{ rangeCombinedPreview() }}</div>
                  @if (rangeError()) {
                    <div class="prismql-form-error">{{ rangeError() }}</div>
                  }
                  <div class="prismql-form-footer">
                    <button type="button" [disabled]="!!rangeError()" (click)="applyDateRange()" class="prismql-search-btn prismql-btn-sm">Use Date Range</button>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      }

      @if (showHelp()) {
        <div class="prismql-popover prismql-help-popover" (mousedown)="keepPopoverOpen($event)">
          <div class="prismql-popover-header">
            <h3 class="prismql-popover-title">{{ effectiveHelpConfig().title || 'How to Use PrismQL' }}</h3>
            <button type="button" (click)="showHelp.set(false)" class="prismql-close-btn">Close</button>
          </div>
          @if (showDefaultHelpSections()) {
            <div class="prismql-two-col">
              @for (sec of effectiveHelpConfig().sections || defaultHelpSections; track sec.title) {
                <div class="prismql-help-card">
                  <div class="prismql-help-card-title">{{ sec.title }}</div>
                  @if (sec.description) { <p class="prismql-help-card-desc">{{ sec.description }}</p> }
                  @if (sec.bullets; as bullets) {
                    <ul class="prismql-md-list">
                      @for (b of bullets; track b) { <li>{{ b }}</li> }
                    </ul>
                  }
                  @if (sec.example) { <code class="prismql-help-example">{{ sec.example }}</code> }
                </div>
              }
            </div>
          }
          @if (customHelpHtml(); as helpHtml) {
            <div [class]="showDefaultHelpSections() ? 'prismql-help-divider prismql-help-custom' : 'prismql-help-custom'" [innerHTML]="helpHtml"></div>
          }
          @if (effectiveHelpConfig().documentUrl; as docUrl) {
            <div class="prismql-help-divider">
              <a [href]="docUrl" target="_blank" rel="noopener noreferrer" class="prismql-help-link">
                {{ effectiveHelpConfig().documentLinkLabel || 'Open Documentation' }} ↗
              </a>
            </div>
          }
        </div>
      }

      @if (errors().length > 0) {
        <div class="prismql-error-box">
          @for (err of errors(); track err.message + err.start) {
            <div class="prismql-error-row"><span class="prismql-error-dot">•</span><span>{{ err.message }}</span></div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --prismql-bg: #ffffff;
      --prismql-text: #0f172a;
      --prismql-border: #cbd5e1;
      --prismql-focus-border: #3b82f6;
      --prismql-focus-ring: rgba(59, 130, 246, 0.16);
      --prismql-radius: 12px;
      --prismql-popover-bg: #ffffff;
      --prismql-popover-text: #0f172a;
      --prismql-popover-border: #e2e8f0;
      --prismql-btn-bg: #f8fafc;
      --prismql-btn-text: #334155;
      --prismql-btn-border: #e2e8f0;
      --prismql-primary-bg: #2563eb;
      --prismql-primary-text: #ffffff;
      --prismql-preset-bg: #ffffff;
      --prismql-preset-text: #334155;
      --prismql-preset-border: #cbd5e1;
      --prismql-tok-field: #1d4ed8;
      --prismql-tok-operator: #b45309;
      --prismql-tok-string: #15803d;
      --prismql-tok-value: #0f766e;
      --prismql-tok-keyword: #7e22ce;
      --prismql-tok-paren: #64748b;
    }
    :host *, :host *::before, :host *::after { box-sizing: border-box; }
    .prismql-host { position: relative; }
    .prismql-rel { position: relative; display: flex; }
    .prismql-layout-right { display: flex; flex-direction: row; align-items: flex-start; gap: 8px; }
    .prismql-layout-left { display: flex; flex-direction: row-reverse; align-items: flex-start; gap: 8px; }
    .prismql-layout-top { display: flex; flex-direction: column-reverse; gap: 8px; }
    .prismql-layout-bottom { display: flex; flex-direction: column; gap: 8px; }
    .prismql-preset-group { display: flex; flex-shrink: 0; align-items: stretch; gap: 6px; }
    .prismql-preset-group--row { width: 100%; justify-content: flex-end; }
    .prismql-input-shell {
      display: flex; min-width: 0; flex: 1 1 auto; align-items: flex-start; gap: 8px; padding: 8px 12px;
      background: var(--prismql-bg); color: var(--prismql-text); border: 1px solid var(--prismql-border);
      border-radius: var(--prismql-radius); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .prismql-input-shell:focus-within { border-color: var(--prismql-focus-border); box-shadow: 0 0 0 4px var(--prismql-focus-ring); }
    .prismql-input-shell--error { border: 2px solid #f87171; box-shadow: 0 0 0 4px rgba(248, 113, 113, 0.18); }
    .prismql-status { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin-top: 4px; flex-shrink: 0; border-radius: 9999px; font-size: 12px; font-weight: 700; }
    .prismql-status--empty { background: #f1f5f9; color: #94a3b8; }
    .prismql-status--valid { background: #d1fae5; color: #047857; }
    .prismql-status--error { background: #fee2e2; color: #b91c1c; }
    .prismql-stack { position: relative; display: grid; flex: 1 1 auto; min-width: 0; overflow: visible; }
    .prismql-backdrop, .prismql-input {
      grid-area: 1 / 1 / 2 / 2; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 14px; line-height: 24px; padding: 4px 0; margin: 0; width: 100%; min-height: 32px;
      white-space: pre-wrap; overflow-wrap: break-word; word-break: break-word;
    }
    .prismql-backdrop { color: var(--prismql-text); pointer-events: none; overflow: hidden; }
    .prismql-input { position: relative; display: block; background: transparent; border: none; outline: none; color: transparent; caret-color: var(--prismql-text); resize: none; overflow: hidden; }
    .prismql-input::placeholder { color: #94a3b8; }
    .prismql-input::selection { background: rgba(37, 99, 235, 0.22); }
    :host ::ng-deep .jql-tok-field { color: var(--prismql-tok-field); }
    :host ::ng-deep .jql-tok-operator { color: var(--prismql-tok-operator); }
    :host ::ng-deep .jql-tok-string { color: var(--prismql-tok-string); }
    :host ::ng-deep .jql-tok-value { color: var(--prismql-tok-value); }
    :host ::ng-deep .jql-tok-keyword { color: var(--prismql-tok-keyword); }
    :host ::ng-deep .jql-tok-paren { color: var(--prismql-tok-paren); }
    :host ::ng-deep .jql-tok-plain { color: var(--prismql-text); }
    :host ::ng-deep .jql-err-mark { text-decoration: wavy underline #dc2626; text-underline-offset: 3px; background: rgba(220, 38, 38, 0.1); border-radius: 2px; }
    .prismql-remove-btn { position: absolute; z-index: 25; width: 17px; height: 17px; padding: 0; border: none; border-radius: 50%; background: #64748b; color: #fff; font-size: 12px; line-height: 17px; text-align: center; cursor: pointer; }
    .prismql-remove-btn:hover { background: #dc2626; }
    .prismql-help-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 28px; height: 28px; margin-top: 2px; padding: 0 7px; flex-shrink: 0; border-radius: 9999px; font-size: 12px; font-weight: 700; cursor: pointer; background: var(--prismql-btn-bg); color: var(--prismql-btn-text); border: 1px solid var(--prismql-btn-border); }
    .prismql-help-btn--active { background: var(--prismql-primary-bg); color: var(--prismql-primary-text); border-color: var(--prismql-primary-bg); }
    .prismql-reset-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; flex-shrink: 0; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; background: var(--prismql-btn-bg); color: var(--prismql-btn-text); border: 1px solid var(--prismql-btn-border); border-radius: calc(var(--prismql-radius) - 4px); }
    .prismql-search-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; flex-shrink: 0; padding: 6px 14px; font-size: 12px; font-weight: 600; border: none; cursor: pointer; background: var(--prismql-primary-bg); color: var(--prismql-primary-text); border-radius: calc(var(--prismql-radius) - 4px); }
    .prismql-accent-btn { padding: 4px 10px; border: none; border-radius: 6px; background: #7c3aed; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; }
    .prismql-btn-sm { padding: 4px 10px; }
    .prismql-reset-btn:disabled, .prismql-search-btn:disabled, .prismql-preset-btn:disabled { cursor: not-allowed; opacity: 0.45; }
    .prismql-btn-icon { width: 14px; height: 14px; object-fit: contain; flex-shrink: 0; }
    .prismql-svg-icon { width: 16px; height: 16px; flex-shrink: 0; }
    .prismql-caret-icon { width: 14px; height: 14px; flex-shrink: 0; opacity: 0.65; }
    .prismql-btn-label { font-size: 12px; font-weight: 600; }
    .prismql-active-dot { width: 6px; height: 6px; border-radius: 50%; background: #6366f1; }
    .prismql-preset-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 48px; padding: 8px 10px; cursor: pointer; background: var(--prismql-preset-bg); color: var(--prismql-preset-text); border: 1px solid var(--prismql-preset-border); border-radius: var(--prismql-radius); }
    .prismql-popover { position: absolute; top: 100%; z-index: 40; margin-top: 6px; background: var(--prismql-popover-bg); color: var(--prismql-popover-text); border: 1px solid var(--prismql-popover-border); border-radius: var(--prismql-radius); box-shadow: 0 18px 36px -10px rgba(15, 23, 42, 0.22); }
    .prismql-popover--right { right: 0; }
    .prismql-popover--left { left: 0; }
    .prismql-popover--preset { width: 320px; overflow: hidden; }
    .prismql-popover--form { width: 320px; padding: 16px; }
    .prismql-popover-bar { display: flex; justify-content: space-between; padding: 8px 14px; border-bottom: 1px solid var(--prismql-popover-border); background: rgba(148, 163, 184, 0.08); }
    .prismql-popover-bar-actions { display: flex; align-items: center; gap: 8px; }
    .prismql-popover-kicker { font-size: 11px; font-weight: 600; text-transform: uppercase; opacity: 0.7; }
    .prismql-popover-hint { font-size: 10px; opacity: 0.55; }
    .prismql-popover-header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 8px; margin-bottom: 12px; border-bottom: 1px solid var(--prismql-popover-border); }
    .prismql-popover-title { margin: 0; font-size: 14px; font-weight: 600; }
    .prismql-popover-subtitle { margin: 2px 0 0; font-size: 12px; opacity: 0.7; }
    .prismql-close-btn { border: none; background: transparent; color: inherit; opacity: 0.6; font-size: 12px; cursor: pointer; }
    .prismql-preset-close-btn { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; border-radius: 4px; font-size: 16px; line-height: 1; }
    .prismql-preset-close-btn:hover, .prismql-preset-close-btn:focus-visible { opacity: 1; background: rgba(148, 163, 184, 0.16); }
    .prismql-preset-list { list-style: none; margin: 0; padding: 4px 0; max-height: 280px; overflow-y: auto; }
    .prismql-preset-item { display: flex; justify-content: space-between; gap: 8px; padding: 10px 14px; border-bottom: 1px solid rgba(148, 163, 184, 0.14); }
    .prismql-preset-item--active { background: rgba(59, 130, 246, 0.1); }
    .prismql-preset-select { flex: 1 1 auto; min-width: 0; border: none; background: transparent; color: inherit; text-align: left; padding: 0; cursor: pointer; }
    .prismql-preset-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .prismql-preset-title { font-size: 12px; font-weight: 600; }
    .prismql-preset-desc { margin: 3px 0 0; font-size: 11px; opacity: 0.75; }
    .prismql-preset-query { margin: 3px 0 0; font-family: ui-monospace, monospace; font-size: 11px; opacity: 0.55; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .prismql-preset-actions { display: flex; gap: 2px; flex-shrink: 0; }
    .prismql-icon-action { border: none; background: transparent; color: #94a3b8; font-size: 12px; padding: 4px; cursor: pointer; }
    .prismql-icon-action--star-on { color: #f59e0b; }
    .prismql-icon-action--danger:hover { color: #dc2626; }
    .prismql-badge { padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .prismql-badge--amber { background: #fef3c7; color: #92400e; }
    .prismql-badge--indigo { background: #e0e7ff; color: #4338ca; }
    .prismql-badge--muted { background: rgba(148, 163, 184, 0.18); }
    .prismql-inline-error { padding: 8px 14px; background: #fef2f2; color: #b91c1c; font-size: 11px; }
    .prismql-form-error { margin-bottom: 10px; padding: 6px 10px; border-radius: 8px; background: #fef2f2; color: #b91c1c; font-size: 12px; }
    .prismql-form-body { display: flex; flex-direction: column; gap: 10px; }
    .prismql-field { display: flex; flex-direction: column; gap: 4px; }
    .prismql-field-label { font-size: 12px; font-weight: 600; }
    .prismql-checkbox-row { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; cursor: pointer; user-select: none; }
    .prismql-checkbox { width: 14px; height: 14px; margin: 0; accent-color: var(--prismql-primary-bg); cursor: pointer; }
    .prismql-text-input { width: 100%; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--prismql-border); background: var(--prismql-bg); color: var(--prismql-text); font-size: 12px; outline: none; }
    .prismql-select { padding: 4px 6px; border-radius: 6px; border: 1px solid var(--prismql-border); background: var(--prismql-bg); color: var(--prismql-text); font-size: 12px; }
    .prismql-num-input { width: 60px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--prismql-border); background: var(--prismql-bg); color: var(--prismql-text); font-size: 12px; }
    .prismql-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .prismql-mono-accent { font-family: ui-monospace, monospace; font-weight: 600; color: var(--prismql-tok-field); }
    .prismql-form-footer { display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid var(--prismql-popover-border); }
    .prismql-suggestions { left: 0; right: 0; list-style: none; margin: 6px 0 0; padding: 6px 0; max-height: 240px; overflow-y: auto; z-index: 30; }
    .prismql-suggestion-item { display: flex; justify-content: space-between; padding: 8px 14px; font-size: 13px; cursor: pointer; }
    .prismql-suggestion-item--active { background: rgba(59, 130, 246, 0.12); color: var(--prismql-tok-field); }
    .prismql-suggestion-label { font-family: ui-monospace, monospace; font-weight: 500; }
    .prismql-suggestion-tag { padding: 2px 8px; border-radius: 4px; background: rgba(148, 163, 184, 0.16); font-size: 11px; text-transform: uppercase; }
    .prismql-date-popover { left: 0; width: 100%; max-width: 520px; padding: 16px; z-index: 35; }
    .prismql-date-body { display: flex; flex-direction: column; gap: 12px; }
    .prismql-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .prismql-date-chip { padding: 4px 10px; border-radius: 8px; border: 1px solid #d8b4fe; background: #faf5ff; color: #7e22ce; font-family: ui-monospace, monospace; font-size: 12px; cursor: pointer; }
    .prismql-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    @media (max-width: 640px) { .prismql-two-col { grid-template-columns: 1fr; } }
    .prismql-card { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 8px; border: 1px solid var(--prismql-popover-border); background: rgba(148, 163, 184, 0.08); }
    .prismql-inline-row { display: flex; align-items: center; gap: 6px; }
    .prismql-mode-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 2px; }
    .prismql-mode-toggle { display: inline-flex; border: 1px solid var(--prismql-border); border-radius: 6px; overflow: hidden; }
    .prismql-mode-btn { padding: 2px 6px; border: none; background: transparent; color: inherit; opacity: 0.7; font-size: 10px; font-weight: 600; cursor: pointer; }
    .prismql-mode-btn--active { background: var(--prismql-primary-bg); color: var(--prismql-primary-text); opacity: 1; }
    .prismql-range-preview { font-size: 11px; padding: 5px 8px; border-radius: 6px; background: var(--prismql-bg); border: 1px dashed var(--prismql-border); opacity: 0.9; }
    .prismql-today-tag { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; color: var(--prismql-tok-keyword); }
    .prismql-resolved-note { margin: 0; font-size: 11px; opacity: 0.7; }
    .prismql-help-popover { right: 0; width: 100%; max-width: 576px; max-height: 448px; overflow-y: auto; padding: 16px; }
    .prismql-help-card { display: flex; flex-direction: column; gap: 5px; padding: 10px; border-radius: 8px; background: rgba(148, 163, 184, 0.09); font-size: 12px; }
    .prismql-help-card-title { font-weight: 600; }
    .prismql-help-card-desc { margin: 0; opacity: 0.85; line-height: 1.45; }
    .prismql-help-example { display: block; padding: 4px 8px; border-radius: 6px; background: var(--prismql-bg); font-family: ui-monospace, monospace; font-size: 11px; }
    .prismql-help-divider { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--prismql-popover-border); }
    .prismql-help-custom { font-size: 12px; }
    .prismql-help-link { color: var(--prismql-primary-bg); font-size: 12px; font-weight: 600; text-decoration: none; }
    :host ::ng-deep .prismql-md-h4 { margin: 8px 0 4px; font-size: 12px; font-weight: 700; }
    :host ::ng-deep .prismql-md-h5 { margin: 8px 0 4px; font-size: 12px; font-weight: 600; }
    :host ::ng-deep .prismql-md-p { margin: 4px 0; line-height: 1.5; }
    :host ::ng-deep .prismql-md-list { margin: 4px 0; padding-left: 18px; list-style: disc; }
    :host ::ng-deep .prismql-md-code { background: rgba(148, 163, 184, 0.18); padding: 1px 4px; border-radius: 4px; font-family: ui-monospace, monospace; font-size: 11px; }
    .prismql-error-box { margin-top: 8px; padding: 8px 14px; border-radius: 8px; border: 1px solid #fecaca; background: #fef2f2; color: #b91c1c; font-size: 12px; }
    .prismql-error-row { display: flex; gap: 6px; }
    .prismql-error-dot { font-weight: 700; }
  `]
})
export class PrismQlEditorComponent implements OnInit {
  private readonly sanitizer = inject(DomSanitizer);

  @ViewChild('queryInput') queryInputRef!: ElementRef<HTMLTextAreaElement>;
  @ViewChild('backdrop') backdropRef!: ElementRef<HTMLDivElement>;
  @ViewChild('editorStack') editorStackRef!: ElementRef<HTMLDivElement>;

  @Input() set fields(val: PrismQlFieldConfig[]) {
    this.fieldList.set([...(val || [])]);
    if (!this.query().trim()) this.query.set(this.buildMandatoryDefaultsQuery());
  }
  @Input() set presets(val: PrismQlPresetConfig[]) {
    this.presetList.set([...(val || [])]);
  }
  @Input() set defaultPresetId(val: string | null | undefined) {
    this.defaultPresetOverride.set(val ?? null);
  }
  @Input() placeholder = 'Enter PrismQL query...';
  @Input() set customHelp(val: Partial<PrismQlHelpConfig> | undefined) {
    if (val) this.helpConfigInput.set(val);
  }
  @Input() set datePickerConfig(val: Partial<PrismQlDatePickerConfig> | undefined) {
    if (val) this.datePickerConfigInput.set(val);
  }
  @Input() set presetConfig(val: Partial<PrismQlPresetControlsConfig> | undefined) {
    if (val) this.presetConfigInput.set(val);
  }
  @Input() set buttonsConfig(val: Partial<PrismQlButtonsConfig> | undefined) {
    if (val) this.buttonsConfigInput.set(val);
  }
  @Input() helpButtonTemplate?: TemplateRef<unknown>;
  @Input() resetButtonTemplate?: TemplateRef<unknown>;
  @Input() searchButtonTemplate?: TemplateRef<unknown>;

  @Output() ready = new EventEmitter<PrismQlEditorApi>();
  @Output() queryChange = new EventEmitter<string>();
  @Output() search = new EventEmitter<string>();
  @Output() presetApplied = new EventEmitter<PrismQlPresetConfig>();
  @Output() presetSaved = new EventEmitter<PrismQlPresetConfig>();
  @Output() presetUpdated = new EventEmitter<PrismQlPresetConfig>();
  @Output() presetDeleted = new EventEmitter<PrismQlPresetConfig>();
  @Output() presetActionFailed = new EventEmitter<{ operation: 'save' | 'update' | 'delete' | 'setDefault'; message: string }>();

  readonly fieldList = signal<PrismQlFieldConfig[]>([]);
  readonly presetList = signal<PrismQlPresetConfig[]>([]);
  readonly defaultPresetOverride = signal<string | null>(null);
  readonly query = signal('');

  readonly defaultHelpSections = DEFAULT_PRISMQL_HELP_SECTIONS;
  private readonly helpConfigInput = signal<Partial<PrismQlHelpConfig>>({});
  private readonly helpConfigApi = signal<Partial<PrismQlHelpConfig>>({});
  private readonly datePickerConfigInput = signal<Partial<PrismQlDatePickerConfig>>({});
  private readonly datePickerConfigApi = signal<Partial<PrismQlDatePickerConfig>>({});
  private readonly presetConfigInput = signal<Partial<PrismQlPresetControlsConfig>>({});
  private readonly presetConfigApi = signal<Partial<PrismQlPresetControlsConfig>>({});
  private readonly buttonsConfigInput = signal<Partial<PrismQlButtonsConfig>>({});
  private readonly buttonsConfigApi = signal<Partial<PrismQlButtonsConfig>>({});

  readonly effectiveHelpConfig = computed<PrismQlHelpConfig>(() => ({ visible: true, title: 'How to Use PrismQL', ...this.helpConfigInput(), ...this.helpConfigApi() }));
  readonly effectiveDatePickerConfig = computed<PrismQlDatePickerConfig>(() => ({ showCalendar: true, showTodayOffset: true, showQuickPresets: true, ...this.datePickerConfigInput(), ...this.datePickerConfigApi() }));
  readonly effectivePresetConfig = computed<PrismQlPresetControlsConfig>(() => ({ visible: true, allowSave: true, allowEdit: true, allowDelete: true, allowSetDefault: true, allowShare: true, placement: 'right', minNameLength: 2, maxNameLength: 60, allowDuplicateNames: false, ...this.presetConfigInput(), ...this.presetConfigApi() }));
  readonly effectiveButtonsConfig = computed<PrismQlButtonsConfig>(() => ({
    help: { ...this.buttonsConfigInput().help, ...this.buttonsConfigApi().help },
    reset: { ...this.buttonsConfigInput().reset, ...this.buttonsConfigApi().reset },
    search: { ...this.buttonsConfigInput().search, ...this.buttonsConfigApi().search },
    presetsDropdown: { ...this.buttonsConfigInput().presetsDropdown, ...this.buttonsConfigApi().presetsDropdown },
    savePreset: { ...this.buttonsConfigInput().savePreset, ...this.buttonsConfigApi().savePreset }
  }));

  readonly showDropdown = signal(false);
  readonly showHelp = signal(false);
  readonly showPresetsDropdown = signal(false);
  readonly showSavePreset = signal(false);
  readonly suggestions = signal<PrismQlSuggestion[]>([]);
  readonly datePickerCtx = signal<PrismQlDatePickerContext | null>(null);
  readonly activeIndex = signal(0);
  readonly hoveredClause = signal<{ clause: PrismQlClauseRange; left: number; top: number } | null>(null);

  readonly editingPresetId = signal<string | null>(null);
  readonly newPresetLabel = signal('');
  readonly newPresetDescription = signal('');
  readonly newPresetIsShared = signal(false);
  readonly presetFormError = signal<string | null>(null);
  readonly presetActionError = signal<string | null>(null);

  readonly todayIso = resolveTodayOffset(0);
  readonly singleCalendarDate = signal(this.todayIso);
  readonly singleOffsetSign = signal<'+' | '-'>('-');
  readonly singleOffsetDays = signal(7);
  readonly rangeStartDate = signal(resolveTodayOffset(-7));
  readonly rangeEndDate = signal(this.todayIso);
  readonly rangeStartMode = signal<'calendar' | 'today'>('calendar');
  readonly rangeEndMode = signal<'calendar' | 'today'>('calendar');
  readonly rangeStartSign = signal<'+' | '-'>('-');
  readonly rangeStartDays = signal(7);
  readonly rangeEndSign = signal<'+' | '-'>('+');
  readonly rangeEndDays = signal(0);

  private suggestionBindings = new Map<string, PrismQlLoadSuggestionsFn>();
  private presetServiceRef?: PrismQlPresetService;
  private suggestionReqId = 0;
  private replaceStart = 0;
  private replaceEnd = 0;
  private suppressBlur = false;

  readonly engine = computed(() => new PrismQlEngine(this.fieldList()));
  readonly validationResult = computed(() => this.engine().validateAndMap(this.query()));
  readonly isValid = computed(() => this.validationResult().isValid);
  readonly errors = computed(() => this.validationResult().errors);
  readonly mappedQuery = computed(() => this.validationResult().mappedQuery);
  readonly clauses = computed(() => this.engine().getClauseRanges(this.query()));

  readonly activePreset = computed(() => {
    const q = this.query().trim();
    return this.presetList().find(p => p.query.trim() === q);
  });

  readonly isResetDisabled = computed(() => {
    const q = this.query().trim();
    if (!q) return true;
    return !/\border\s+by\b/i.test(q) && !this.clauses().some(c => c.removable);
  });

  readonly activeSingleDatePresets = computed(() => this.effectiveDatePickerConfig().singlePresets ?? DEFAULT_SINGLE_DATE_PRESETS);
  readonly activeRangeDatePresets = computed(() => this.effectiveDatePickerConfig().rangePresets ?? DEFAULT_RANGE_DATE_PRESETS);
  readonly singleOffsetPreview = computed(() => resolveTodayOffset((this.singleOffsetSign() === '-' ? -1 : 1) * this.singleOffsetDays()));
  readonly effectiveRangeStartMode = computed<'calendar' | 'today'>(() => {
    const cfg = this.effectiveDatePickerConfig();
    if (cfg.showCalendar === false) return 'today';
    if (cfg.showTodayOffset === false) return 'calendar';
    return this.rangeStartMode();
  });
  readonly effectiveRangeEndMode = computed<'calendar' | 'today'>(() => {
    const cfg = this.effectiveDatePickerConfig();
    if (cfg.showCalendar === false) return 'today';
    if (cfg.showTodayOffset === false) return 'calendar';
    return this.rangeEndMode();
  });
  readonly rangeStartOffsetPreview = computed(() => resolveTodayOffset(this.toSignedDays(this.rangeStartSign(), this.rangeStartDays())));
  readonly rangeEndOffsetPreview = computed(() => resolveTodayOffset(this.toSignedDays(this.rangeEndSign(), this.rangeEndDays())));
  readonly rangeStartResolved = computed(() => (this.effectiveRangeStartMode() === 'calendar' ? this.rangeStartDate() : this.rangeStartOffsetPreview()));
  readonly rangeEndResolved = computed(() => (this.effectiveRangeEndMode() === 'calendar' ? this.rangeEndDate() : this.rangeEndOffsetPreview()));
  readonly rangeStartExpr = computed(() => (this.effectiveRangeStartMode() === 'calendar' ? `"${this.rangeStartDate()}"` : this.formatTodayOffsetExpr(this.rangeStartSign(), this.rangeStartDays())));
  readonly rangeEndExpr = computed(() => (this.effectiveRangeEndMode() === 'calendar' ? `"${this.rangeEndDate()}"` : this.formatTodayOffsetExpr(this.rangeEndSign(), this.rangeEndDays())));
  readonly rangeCombinedPreview = computed(() => `${this.rangeStartExpr()} AND ${this.rangeEndExpr()}`);
  readonly rangeError = computed(() => {
    const s = this.rangeStartResolved();
    const e = this.rangeEndResolved();
    if (!s || !e) return 'Please choose both start and end dates.';
    return s > e ? `Start date (${s}) cannot be after end date (${e}).` : null;
  });

  readonly hasCustomHelpDoc = computed(() => Boolean(this.effectiveHelpConfig().customHtml || this.effectiveHelpConfig().customMarkdown));
  readonly showDefaultHelpSections = computed(() => !this.hasCustomHelpDoc() || this.effectiveHelpConfig().mode === 'append');
  readonly customHelpHtml = computed<SafeHtml | null>(() => {
    const cfg = this.effectiveHelpConfig();
    if (cfg.customHtml) return this.sanitizer.bypassSecurityTrustHtml(cfg.customHtml);
    if (cfg.customMarkdown) return this.sanitizer.bypassSecurityTrustHtml(renderPrismQlMarkdown(cfg.customMarkdown));
    return null;
  });

  readonly layoutWrapperClass = computed(() => `prismql-layout-${this.effectivePresetConfig().placement || 'right'}`);
  readonly presetContainerClass = computed(() => {
    const p = this.effectivePresetConfig().placement || 'right';
    return p === 'top' || p === 'bottom' ? 'prismql-preset-group prismql-preset-group--row' : 'prismql-preset-group';
  });

  readonly highlightedHtml = computed<SafeHtml>(() => {
    const q = this.query();
    if (!q) return this.sanitizer.bypassSecurityTrustHtml('&#8203;');
    const tokens = this.engine().getHighlightTokens(q);
    const activeErrors = this.errors().filter(e => e.end > e.start);
    const currentClauses = this.clauses();
    let html = '';
    let cursor = 0;
    for (const tok of tokens) {
      if (tok.start > cursor) html += this.escapeHtml(q.slice(cursor, tok.start));
      const hasError = activeErrors.some(e => tok.start < e.end && tok.end > e.start);
      const clause = tok.category === 'field' ? currentClauses.find(c => c.removable && c.fieldStart === tok.start) : undefined;
      const cls = `jql-tok-${tok.category}${hasError ? ' jql-err-mark' : ''}`;
      const attr = clause ? ` data-clause-idx="${clause.index}"` : '';
      html += `<span class="${cls}"${attr}>${this.escapeHtml(q.slice(tok.start, tok.end))}</span>`;
      cursor = tok.end;
    }
    if (cursor < q.length) html += this.escapeHtml(q.slice(cursor));
    html += '&#8203;';
    return this.sanitizer.bypassSecurityTrustHtml(html);
  });

  private readonly api: PrismQlEditorApi = {
    loadFields: async (source, options) => {
      const loaded = typeof source === 'function' ? await source() : source;
      this.fieldList.set([...loaded]);
      if (options?.resetQueryToDefaults || (!options?.preserveExistingQuery && !this.query().trim())) {
        this.setQueryInternal(this.buildMandatoryDefaultsQuery());
      }
    },
    getFields: () => this.fieldList(),
    registerSuggestionProvider: (fieldKey: string, provider: PrismQlSuggestionProvider, methodName?: string) => {
      const key = fieldKey.trim().toLowerCase();
      if (typeof provider === 'function') {
        this.suggestionBindings.set(key, provider as PrismQlLoadSuggestionsFn);
      } else if (provider && methodName && typeof provider[methodName] === 'function') {
        const fn = provider[methodName] as PrismQlLoadSuggestionsFn;
        this.suggestionBindings.set(key, (f, term) => fn.call(provider, f, term));
      }
    },
    setQuery: q => this.setQueryInternal(q),
    getQuery: () => this.query(),
    getMappedQuery: () => this.mappedQuery(),
    validate: () => this.validationResult(),
    reset: () => this.resetToMandatory(),
    configureHelp: cfg => this.helpConfigApi.update(prev => ({ ...prev, ...cfg })),
    configureDatePicker: cfg => this.datePickerConfigApi.update(prev => ({ ...prev, ...cfg })),
    configurePresets: cfg => this.presetConfigApi.update(prev => ({ ...prev, ...cfg })),
    configureButtons: cfg => this.buttonsConfigApi.update(prev => ({
      help: cfg.help !== undefined ? { ...prev.help, ...cfg.help } : prev.help,
      reset: cfg.reset !== undefined ? { ...prev.reset, ...cfg.reset } : prev.reset,
      search: cfg.search !== undefined ? { ...prev.search, ...cfg.search } : prev.search,
      presetsDropdown: cfg.presetsDropdown !== undefined ? { ...prev.presetsDropdown, ...cfg.presetsDropdown } : prev.presetsDropdown,
      savePreset: cfg.savePreset !== undefined ? { ...prev.savePreset, ...cfg.savePreset } : prev.savePreset
    })),
    setPresetService: async (service, options) => {
      this.presetServiceRef = service;
      const list = await service.getPresets();
      this.presetList.set([...list]);
      if (options?.defaultPresetId !== undefined) this.defaultPresetOverride.set(options.defaultPresetId);
      if (options?.applyDefault) {
        const target = this.resolveDefaultPreset();
        if (target) this.setQueryInternal(target.query);
      }
    },
    setDefaultPresetOverride: (id, applyNow) => {
      this.defaultPresetOverride.set(id);
      if (applyNow) {
        const target = this.resolveDefaultPreset();
        if (target) this.setQueryInternal(target.query);
      }
    },
    getPresets: () => this.presetList()
  };

  ngOnInit(): void {
    const def = this.resolveDefaultPreset();
    if (def) this.setQueryInternal(def.query);
    else if (!this.query().trim()) this.setQueryInternal(this.buildMandatoryDefaultsQuery());
    this.ready.emit(this.api);
  }

  onTextareaInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    if (/[\r\n]/.test(el.value)) {
      const pos = el.selectionStart ?? el.value.length;
      el.value = el.value.replace(/\r?\n/g, ' ');
      el.setSelectionRange(pos, pos);
    }
    this.setQueryInternal(el.value);
    void this.updateSuggestions();
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey && event.code === 'Space') { event.preventDefault(); void this.updateSuggestions(); return; }
    if (event.key === 'Escape') { this.closePopovers(); return; }
    const list = this.suggestions();
    if (this.showDropdown() && !this.datePickerCtx() && list.length > 0) {
      if (event.key === 'ArrowDown') { event.preventDefault(); this.activeIndex.set((this.activeIndex() + 1) % list.length); return; }
      if (event.key === 'ArrowUp') { event.preventDefault(); this.activeIndex.set((this.activeIndex() - 1 + list.length) % list.length); return; }
      if (event.key === 'Tab' || event.key === 'Enter') { event.preventDefault(); this.selectSuggestion(list[this.activeIndex()]); return; }
    }
    if (event.key === 'Enter') { event.preventDefault(); if (this.isValid()) this.submitQuery(); }
  }

  async updateSuggestions(): Promise<void> {
    const reqId = ++this.suggestionReqId;
    const el = this.queryInputRef?.nativeElement;
    const q = this.query();
    const cursor = el ? (el.selectionStart ?? q.length) : q.length;
    const res = this.engine().getSuggestions(q, cursor);

    let nextDateCtx = res.dateContext;
    if (nextDateCtx && this.effectiveDatePickerConfig().onDatePickerOpen) {
      const allow = this.effectiveDatePickerConfig().onDatePickerOpen!(nextDateCtx);
      if (allow === false) nextDateCtx = null;
    }

    let nextSuggestions = res.suggestions;
    if (res.isValueState && res.activeField) {
      const f = res.activeField;
      const provider =
        this.suggestionBindings.get(f.columnId.toLowerCase()) ??
        this.suggestionBindings.get(f.displayName.toLowerCase()) ??
        (f.entityName ? this.suggestionBindings.get(`${f.entityName}.${f.columnId}`.toLowerCase()) : undefined);
      if (provider) {
        try {
          const vals = await provider(f, res.filterText);
          if (reqId !== this.suggestionReqId) return;
          nextSuggestions = vals.map(v => ({
            label: v,
            insertValue: f.type === 'number' ? v : `"${v}"`,
            category: 'VALUE' as const
          }));
        } catch { /* fallback to static */ }
      }
    }

    this.suggestions.set(nextSuggestions);
    this.datePickerCtx.set(nextDateCtx);
    this.replaceStart = res.replaceStart;
    this.replaceEnd = res.replaceEnd;
    this.activeIndex.set(0);
    this.showHelp.set(false);
    this.showPresetsDropdown.set(false);
    this.showSavePreset.set(false);
    this.showDropdown.set(nextSuggestions.length > 0 || nextDateCtx !== null);
  }

  selectSuggestion(item: PrismQlSuggestion, event?: MouseEvent): void {
    event?.preventDefault();
    const suffix = item.insertValue.endsWith('(') ? '' : ' ';
    this.insertTextAtSelection(item.insertValue + suffix);
  }

  insertDateExpr(expr: string): void { this.insertTextAtSelection(expr + ' '); }
  onSingleCalendarDateInput(e: Event): void { this.singleCalendarDate.set((e.target as HTMLInputElement).value); }
  onSingleOffsetSignChange(e: Event): void { this.singleOffsetSign.set((e.target as HTMLSelectElement).value as '+' | '-'); }
  onSingleOffsetDaysInput(e: Event): void { this.singleOffsetDays.set(Number((e.target as HTMLInputElement).value) || 0); }
  onRangeStartDateInput(e: Event): void { this.rangeStartDate.set((e.target as HTMLInputElement).value); }
  onRangeEndDateInput(e: Event): void { this.rangeEndDate.set((e.target as HTMLInputElement).value); }
  onRangeStartSignChange(e: Event): void { this.rangeStartSign.set((e.target as HTMLSelectElement).value as '+' | '-'); }
  onRangeStartDaysInput(e: Event): void { this.rangeStartDays.set(Math.max(0, Number((e.target as HTMLInputElement).value) || 0)); }
  onRangeEndSignChange(e: Event): void { this.rangeEndSign.set((e.target as HTMLSelectElement).value as '+' | '-'); }
  onRangeEndDaysInput(e: Event): void { this.rangeEndDays.set(Math.max(0, Number((e.target as HTMLInputElement).value) || 0)); }

  applySingleCalendarDate(): void { this.insertDateExpr(`"${this.singleCalendarDate()}"`); }
  applySingleTodayOffset(): void { this.insertDateExpr(this.formatTodayOffsetExpr(this.singleOffsetSign(), this.singleOffsetDays())); }
  applyDateRange(): void { if (!this.rangeError()) this.insertDateExpr(this.rangeCombinedPreview()); }

  private toSignedDays(sign: '+' | '-', days: number): number {
    const n = Math.max(0, Math.floor(Number(days) || 0));
    return sign === '-' ? -n : n;
  }

  private formatTodayOffsetExpr(sign: '+' | '-', days: number): string {
    const n = Math.max(0, Math.floor(Number(days) || 0));
    return n === 0 ? 'TODAY' : `(TODAY ${sign} ${n})`;
  }

  onWrappedEditorMouseMove(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target?.classList.contains('prismql-remove-btn')) return;
    const backdrop = this.backdropRef?.nativeElement;
    const stack = this.editorStackRef?.nativeElement;
    if (!backdrop || !stack) return;
    const stackRect = stack.getBoundingClientRect();
    const spans = backdrop.querySelectorAll<HTMLElement>('[data-clause-idx]');
    const currentClauses = this.clauses();
    for (const span of Array.from(spans)) {
      const rect = span.getBoundingClientRect();
      if (event.clientX >= rect.left - 2 && event.clientX <= rect.right + 14 && event.clientY >= rect.top - 4 && event.clientY <= rect.bottom + 4) {
        const clause = currentClauses[Number(span.dataset['clauseIdx'])];
        if (clause?.removable) {
          this.hoveredClause.set({
            clause,
            left: Math.min(Math.max(0, rect.right - stackRect.left - 4), stackRect.width - 18),
            top: Math.max(-8, rect.top - stackRect.top - 8)
          });
          return;
        }
      }
    }
    this.hoveredClause.set(null);
  }

  removeClause(clause: PrismQlClauseRange, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const q = this.query();
    const updated = (q.slice(0, clause.removeStart) + q.slice(clause.removeEnd)).replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
    this.setQueryInternal(updated);
    this.hoveredClause.set(null);
  }

  resetToMandatory(): void {
    const q = this.query();
    const mandatoryClauses = this.clauses().filter(c => !c.removable).map(c => q.slice(c.clauseStart, c.clauseEnd).trim());
    this.setQueryInternal(mandatoryClauses.length > 0 ? mandatoryClauses.join(' AND ') : this.buildMandatoryDefaultsQuery());
    this.closePopovers();
  }

  submitQuery(): void {
    if (!this.isValid()) return;
    this.closePopovers();
    this.search.emit(this.mappedQuery());
  }

  toggleHelp(event: MouseEvent): void {
    event.preventDefault();
    if (this.effectiveHelpConfig().onHelpClick?.() === false) return;
    const next = !this.showHelp();
    this.closePopovers();
    this.showHelp.set(next);
  }

  togglePresetsDropdown(event: MouseEvent): void {
    event.preventDefault();
    const next = !this.showPresetsDropdown();
    this.closePopovers();
    this.presetActionError.set(null);
    this.showPresetsDropdown.set(next);
  }

  toggleSavePreset(event: MouseEvent): void {
    event.preventDefault();
    const next = !this.showSavePreset();
    this.closePopovers();
    if (next) {
      this.editingPresetId.set(null);
      this.newPresetLabel.set('');
      this.newPresetDescription.set('');
      this.newPresetIsShared.set(false);
      this.presetFormError.set(null);
      this.showSavePreset.set(true);
    }
  }

  applyPreset(preset: PrismQlPresetConfig): void {
    this.setQueryInternal(preset.query);
    this.closePopovers();
    this.presetApplied.emit(preset);
  }

  isEffectiveDefaultPreset(preset: PrismQlPresetConfig): boolean {
    const ov = this.defaultPresetOverride();
    return ov ? preset.id === ov : Boolean(preset.isDefault);
  }

  async setAsDefault(id: string, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    this.defaultPresetOverride.set(null);
    this.presetList.update(list => list.map(p => ({ ...p, isDefault: p.id === id })));
    try {
      await this.presetServiceRef?.setDefaultPreset?.(id);
    } catch (error) {
      this.presetActionError.set(this.presetErrorMessage(error, 'Unable to set the default preset.'));
      this.defaultPresetOverride.set(null);
      this.presetActionFailed.emit({ operation: 'setDefault', message: this.presetActionError()! });
      await this.refreshPresets();
    }
  }

  async startEditPreset(preset: PrismQlPresetConfig, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const validator = this.effectivePresetConfig().validatePresetEdit;
    if (validator) {
      const res = await validator(preset);
      if (!res.valid) { this.presetActionError.set(res.message || 'This preset cannot be edited.'); return; }
    }
    this.closePopovers();
    this.editingPresetId.set(preset.id);
    this.newPresetLabel.set(preset.label);
    this.newPresetDescription.set(preset.description || '');
    this.newPresetIsShared.set(Boolean(preset.isShared));
    this.showSavePreset.set(true);
  }

  async removePreset(preset: PrismQlPresetConfig, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const validator = this.effectivePresetConfig().validatePresetDelete;
    if (validator) {
      const res = await validator(preset);
      if (!res.valid) { this.presetActionError.set(res.message || 'This preset cannot be deleted.'); return; }
    }
    try {
      await this.presetServiceRef?.deletePreset?.(preset.id);
      this.presetList.update(list => list.filter(p => p.id !== preset.id));
      this.presetDeleted.emit(preset);
    } catch (error) {
      this.presetActionError.set(this.presetErrorMessage(error, 'Unable to delete the preset.'));
      this.presetActionFailed.emit({ operation: 'delete', message: this.presetActionError()! });
    }
  }

  onPresetLabelInput(e: Event): void { this.newPresetLabel.set((e.target as HTMLInputElement).value); }
  onPresetDescriptionInput(e: Event): void { this.newPresetDescription.set((e.target as HTMLInputElement).value); }
  onPresetSharedChange(e: Event): void { this.newPresetIsShared.set((e.target as HTMLInputElement).checked); }

  async saveCurrentAsPreset(): Promise<void> {
    const label = this.newPresetLabel().trim();
    const cfg = this.effectivePresetConfig();
    const minLen = cfg.minNameLength ?? 2;
    if (label.length < minLen) { this.presetFormError.set(`Preset name must be at least ${minLen} characters.`); return; }
    const editId = this.editingPresetId();
    if (cfg.allowDuplicateNames === false) {
      const dup = this.presetList().some(p => p.id !== editId && p.label.toLowerCase() === label.toLowerCase());
      if (dup) { this.presetFormError.set(`A preset named "${label}" already exists.`); return; }
    }
    const allowShare = cfg.allowShare !== false;
    const isShared = allowShare ? this.newPresetIsShared() : false;
    const draft = {
      id: editId ?? undefined,
      label,
      description: this.newPresetDescription().trim() || undefined,
      query: this.query().trim(),
      isShared
    };
    if (cfg.validatePresetSave) {
      const res = await cfg.validatePresetSave(draft, this.presetList());
      if (!res.valid) { this.presetFormError.set(res.message || 'Preset validation failed.'); return; }
    }
    if (editId) {
      const existing = this.presetList().find(p => p.id === editId);
      if (existing) {
        const updated: PrismQlPresetConfig = { ...existing, label, description: draft.description, isShared: allowShare ? isShared : existing.isShared };
        try {
          const saved = await this.presetServiceRef?.updatePreset?.(updated);
          const confirmed = saved && typeof saved === 'object' ? saved : updated;
          this.presetList.update(list => list.map(p => (p.id === editId ? confirmed : p)));
          this.presetUpdated.emit(confirmed);
        } catch (error) {
          const message = this.presetErrorMessage(error, 'Unable to update the preset.');
          this.presetFormError.set(message);
          this.presetActionFailed.emit({ operation: 'update', message });
          return;
        }
      }
    } else {
      const created: PrismQlPresetConfig = { id: `custom-${Date.now()}`, label, description: draft.description, query: draft.query, removable: true, isShared };
      try {
        const saved = await this.presetServiceRef?.savePreset?.(created);
        const confirmed = saved && typeof saved === 'object' ? saved : created;
        this.presetList.update(list => [...list, confirmed]);
        this.presetSaved.emit(confirmed);
      } catch (error) {
        const message = this.presetErrorMessage(error, 'Unable to save the preset.');
        this.presetFormError.set(message);
        this.presetActionFailed.emit({ operation: 'save', message });
        return;
      }
    }
    this.cancelSavePreset();
  }

  cancelSavePreset(): void {
    this.showSavePreset.set(false);
    this.editingPresetId.set(null);
    this.newPresetIsShared.set(false);
    this.presetFormError.set(null);
  }

  private presetErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) return error.message;
    return typeof error === 'string' && error.trim() ? error : fallback;
  }

  private async refreshPresets(): Promise<void> {
    if (!this.presetServiceRef) return;
    try {
      const list = await this.presetServiceRef.getPresets();
      this.presetList.set([...list]);
    } catch {
      // Keep the existing local preset list when a refresh fails.
    }
  }

  keepPopoverOpen(event: MouseEvent): void {
    const tag = (event.target as HTMLElement)?.tagName;
    if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'OPTION' && tag !== 'LABEL') {
      event.preventDefault();
    } else {
      this.suppressBlur = true;
      setTimeout(() => (this.suppressBlur = false), 200);
    }
  }

  closePopovers(): void {
    this.showDropdown.set(false);
    this.datePickerCtx.set(null);
    this.showHelp.set(false);
    this.showPresetsDropdown.set(false);
    this.showSavePreset.set(false);
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscapeKey(event: Event): void {
    if (!this.showDropdown() && !this.showHelp() && !this.showPresetsDropdown() && !this.showSavePreset() && !this.datePickerCtx()) return;
    event.preventDefault();
    event.stopPropagation();
    this.closePopovers();
  }

  onBlur(): void {
    setTimeout(() => { if (!this.suppressBlur) this.closePopovers(); }, 160);
  }

  private setQueryInternal(q: string): void {
    this.query.set(q);
    this.queryChange.emit(q);
  }

  private insertTextAtSelection(inserted: string): void {
    const q = this.query();
    const after = q.slice(this.replaceEnd);
    const trimmed = inserted.endsWith(' ') && (after.startsWith(' ') || after.startsWith(')') || after.startsWith(',')) ? inserted.slice(0, -1) : inserted;
    const updated = q.slice(0, this.replaceStart) + trimmed + after;
    const newCursor = this.replaceStart + trimmed.length;
    this.setQueryInternal(updated);
    setTimeout(() => {
      const el = this.queryInputRef?.nativeElement;
      if (el) {
        el.focus();
        el.setSelectionRange(newCursor, newCursor);
        if (after.trim().length === 0) void this.updateSuggestions();
        else this.closePopovers();
      }
    });
  }

  private resolveDefaultPreset(): PrismQlPresetConfig | undefined {
    const list = this.presetList();
    const ov = this.defaultPresetOverride();
    if (ov) {
      const hit = list.find(p => p.id === ov);
      if (hit) return hit;
    }
    return list.find(p => p.isDefault);
  }

  private buildMandatoryDefaultsQuery(): string {
    return this.fieldList()
      .filter(f => isFieldMandatory(f) && f.defaultValue !== undefined && f.defaultValue !== '')
      .map(f => {
        const name = /\s/.test(f.displayName) ? `"${f.displayName}"` : f.displayName;
        const op = (f.defaultOperator || '=').toUpperCase();
        const val = f.type === 'number' ? f.defaultValue : `"${f.defaultValue}"`;
        return `${name} ${op} ${op === 'IN' || op === 'NOT IN' ? `(${val})` : val}`;
      })
      .join(' AND ');
  }

  private escapeHtml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
