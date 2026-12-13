import {
  OPERATORS_BY_TYPE,
  PrismQlClauseRange,
  PrismQlDatePickerContext,
  PrismQlFieldConfig,
  PrismQlHighlightCategory,
  PrismQlHighlightToken,
  PrismQlSuggestion,
  PrismQlSyntaxResult,
  PrismQlToken,
  isFieldMandatory
} from './prismql.models';
import { PrismQlSyntaxValidator } from './prismql-syntax-validator';

export class PrismQlEngine {
  private fieldMap = new Map<string, PrismQlFieldConfig>();
  private validator: PrismQlSyntaxValidator;

  constructor(private fields: PrismQlFieldConfig[]) {
    this.validator = new PrismQlSyntaxValidator(fields);
    for (const f of fields) {
      this.fieldMap.set(f.displayName.toLowerCase(), f);
      this.fieldMap.set(f.columnId.toLowerCase(), f);
      if (f.entityName) this.fieldMap.set(`${f.entityName}.${f.columnId}`.toLowerCase(), f);
    }
  }

  tokenize(input: string): PrismQlToken[] {
    const tokens: PrismQlToken[] = [];
    let i = 0;
    while (i < input.length) {
      if (/\s/.test(input[i])) { i++; continue; }
      const start = i;
      const ch = input[i];
      if (ch === '(') { tokens.push({ type: 'LPAREN', value: '(', raw: '(', start, end: ++i }); continue; }
      if (ch === ')') { tokens.push({ type: 'RPAREN', value: ')', raw: ')', start, end: ++i }); continue; }
      if (ch === ',') { tokens.push({ type: 'COMMA', value: ',', raw: ',', start, end: ++i }); continue; }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i++;
        let val = '';
        while (i < input.length && input[i] !== quote) val += input[i++];
        const unclosed = i >= input.length;
        if (!unclosed) i++;
        tokens.push({ type: 'QUOTED', value: val, raw: input.slice(start, i), start, end: i, unclosed });
        continue;
      }
      const two = input.slice(i, i + 2);
      if (['!=', '>=', '<=', '!~'].includes(two)) {
        i += 2;
        tokens.push({ type: 'OPERATOR', value: two, raw: two, start, end: i });
        continue;
      }
      if (['=', '>', '<', '~'].includes(ch)) {
        i++;
        tokens.push({ type: 'OPERATOR', value: ch, raw: ch, start, end: i });
        continue;
      }
      while (i < input.length && !/[\s()=<>!~,"']/.test(input[i])) i++;
      const word = input.slice(start, i);
      tokens.push({ type: 'WORD', value: word, raw: word, start, end: i });
    }

    const merged: PrismQlToken[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const curr = tokens[j];
      const next = tokens[j + 1];
      const upper = curr.value.toUpperCase();
      if (curr.type === 'WORD' && upper === 'NOT' && next?.type === 'WORD' && next.value.toUpperCase() === 'IN') {
        merged.push({ type: 'OPERATOR', value: 'NOT IN', raw: input.slice(curr.start, next.end), start: curr.start, end: next.end });
        j++;
      } else if (curr.type === 'WORD' && (upper === 'IN' || upper === 'BETWEEN')) {
        merged.push({ ...curr, type: 'OPERATOR', value: upper });
      } else {
        merged.push(curr);
      }
    }
    return merged;
  }

  validateAndMap(input: string): PrismQlSyntaxResult {
    return this.validator.validate(input, this.tokenize(input));
  }

  private consumeDateExprIndex(tokens: PrismQlToken[], startIdx: number): number {
    const t = tokens[startIdx];
    if (!t) return startIdx;
    if (t.type === 'LPAREN') {
      let idx = startIdx + 1;
      while (idx < tokens.length && tokens[idx].type !== 'RPAREN') idx++;
      return Math.min(idx, tokens.length - 1);
    }
    if (t.type === 'WORD') {
      if (/^TODAY[+-]\d+$/i.test(t.value)) return startIdx;
      if (/^TODAY[+-]$/i.test(t.value)) return tokens[startIdx + 1] ? startIdx + 1 : startIdx;
      if (t.value.toUpperCase() === 'TODAY') {
        const next = tokens[startIdx + 1];
        if (next?.type === 'WORD' && /^[+-]\d+$/.test(next.value)) return startIdx + 1;
        if (next?.type === 'WORD' && (next.value === '+' || next.value === '-')) {
          return tokens[startIdx + 2] ? startIdx + 2 : startIdx + 1;
        }
      }
    }
    return startIdx;
  }

  getSuggestions(input: string, cursorPos: number): {
    suggestions: PrismQlSuggestion[];
    replaceStart: number;
    replaceEnd: number;
    dateContext: PrismQlDatePickerContext | null;
    activeField?: PrismQlFieldConfig;
    filterText: string;
    isValueState: boolean;
  } {
    const allTokens = this.tokenize(input);
    type ParseState =
      | 'FIELD' | 'OPERATOR' | 'VALUE' | 'BETWEEN_START' | 'BETWEEN_AND' | 'BETWEEN_END'
      | 'IN_OPEN' | 'IN_VALUE' | 'IN_SEP' | 'LOGIC' | 'ORDER_BY' | 'ORDER_FIELD' | 'ORDER_DIR' | 'ORDER_COMMA';

    let state: ParseState = 'FIELD';
    let currentField: PrismQlFieldConfig | undefined;
    let replaceStart = cursorPos;
    let replaceEnd = cursorPos;
    let filterText = '';

    for (let i = 0; i < allTokens.length; i++) {
      const t = allTokens[i];
      const upper = t.value.toUpperCase();
      if (cursorPos < t.start) break;

      if ((state === 'VALUE' || state === 'BETWEEN_END') && currentField?.type === 'date') {
        const exprEndIdx = this.consumeDateExprIndex(allTokens, i);
        const exprEnd = allTokens[exprEndIdx].end;
        if (cursorPos <= exprEnd) { replaceStart = t.start; replaceEnd = exprEnd; break; }
        i = exprEndIdx;
        state = 'LOGIC';
        continue;
      }

      if (state === 'BETWEEN_START' && currentField?.type === 'date') {
        const startEndIdx = this.consumeDateExprIndex(allTokens, i);
        const startExprEnd = allTokens[startEndIdx].end;
        if (cursorPos <= startExprEnd) {
          replaceStart = t.start;
          let fullEnd = startExprEnd;
          const maybeAnd = allTokens[startEndIdx + 1];
          if (maybeAnd?.type === 'WORD' && maybeAnd.value.toUpperCase() === 'AND') {
            fullEnd = allTokens[startEndIdx + 2]
              ? allTokens[this.consumeDateExprIndex(allTokens, startEndIdx + 2)].end
              : maybeAnd.end;
          }
          replaceEnd = fullEnd;
          break;
        }
        i = startEndIdx;
        state = 'BETWEEN_AND';
        continue;
      }

      const isStructural =
        (state === 'FIELD' && t.type === 'LPAREN') ||
        (state === 'IN_OPEN' && t.type === 'LPAREN') ||
        (state === 'IN_SEP' && (t.type === 'COMMA' || t.type === 'RPAREN')) ||
        (state === 'LOGIC' && t.type === 'RPAREN') ||
        ((state === 'ORDER_DIR' || state === 'ORDER_COMMA') && t.type === 'COMMA');

      if (!isStructural && cursorPos <= t.end) {
        replaceStart = t.start;
        replaceEnd = t.end;
        filterText = input.slice(t.start, cursorPos).replace(/^["']|["']$/g, '').toLowerCase();
        break;
      }

      if (state === 'FIELD') {
        if (t.type === 'LPAREN') continue;
        currentField = this.fieldMap.get(t.value.toLowerCase());
        state = 'OPERATOR';
      } else if (state === 'OPERATOR') {
        if (upper === 'IN' || upper === 'NOT IN') state = 'IN_OPEN';
        else if (upper === 'BETWEEN') state = 'BETWEEN_START';
        else state = 'VALUE';
      } else if (state === 'VALUE') {
        state = 'LOGIC';
      } else if (state === 'BETWEEN_AND') {
        state = upper === 'AND' ? 'BETWEEN_END' : 'LOGIC';
      } else if (state === 'IN_OPEN') {
        state = t.type === 'LPAREN' ? 'IN_VALUE' : 'LOGIC';
      } else if (state === 'IN_VALUE') {
        state = 'IN_SEP';
      } else if (state === 'IN_SEP') {
        state = t.type === 'COMMA' ? 'IN_VALUE' : 'LOGIC';
      } else if (state === 'LOGIC') {
        if (t.type === 'RPAREN') continue;
        if (upper === 'AND' || upper === 'OR') { state = 'FIELD'; currentField = undefined; }
        else if (upper === 'ORDER') { state = 'ORDER_BY'; currentField = undefined; }
      } else if (state === 'ORDER_BY') {
        if (upper === 'BY') state = 'ORDER_FIELD';
      } else if (state === 'ORDER_FIELD') {
        state = 'ORDER_DIR';
      } else if (state === 'ORDER_DIR') {
        if (upper === 'ASC' || upper === 'DESC') state = 'ORDER_COMMA';
        else if (t.type === 'COMMA') state = 'ORDER_FIELD';
      } else if (state === 'ORDER_COMMA') {
        if (t.type === 'COMMA') state = 'ORDER_FIELD';
      }
    }

    let suggestions: PrismQlSuggestion[] = [];
    let dateContext: PrismQlDatePickerContext | null = null;
    const isValueState = state === 'VALUE' || state === 'IN_VALUE';

    if (state === 'FIELD' || state === 'ORDER_FIELD') {
      suggestions = this.fields
        .filter(
          f =>
            (state !== 'ORDER_FIELD' || f.sortable !== false) &&
            (f.displayName.toLowerCase().includes(filterText) ||
              f.columnId.toLowerCase().includes(filterText) ||
              (f.entityName ? f.entityName.toLowerCase().includes(filterText) : false))
        )
        .map(f => ({
          label: f.displayName,
          insertValue: this.quoteIfNeeded(f.displayName),
          category: 'FIELD' as const,
          detail: f.entityName ? `${f.entityName}.${f.columnId} · ${f.type}` : f.type
        }));
    } else if (state === 'OPERATOR' && currentField) {
      suggestions = OPERATORS_BY_TYPE[currentField.type]
        .filter(op => op.toLowerCase().includes(filterText))
        .map(op => ({
          label: op,
          insertValue: op === 'IN' || op === 'NOT IN' ? `${op} (` : op,
          category: 'OPERATOR' as const,
          detail: currentField!.type === 'date' ? (op === '=' ? 'Equal' : 'Range') : 'Operator'
        }));
    } else if (state === 'VALUE' && currentField?.type === 'date') {
      dateContext = { field: currentField, mode: 'single', replaceStart, replaceEnd };
    } else if (state === 'BETWEEN_START' && currentField?.type === 'date') {
      dateContext = { field: currentField, mode: 'range', replaceStart, replaceEnd };
    } else if (state === 'BETWEEN_AND') {
      suggestions = [{ label: 'AND', insertValue: 'AND', category: 'LOGIC' as const, detail: 'Range end' }];
    } else if (state === 'BETWEEN_END' && currentField?.type === 'date') {
      dateContext = { field: currentField, mode: 'single', replaceStart, replaceEnd };
    } else if (isValueState && currentField?.suggestList?.length) {
      suggestions = currentField.suggestList
        .filter(v => v.toLowerCase().includes(filterText))
        .map(v => ({
          label: v,
          insertValue: currentField!.type === 'number' ? v : this.quoteIfNeeded(v, true),
          category: 'VALUE' as const
        }));
    } else if (state === 'LOGIC') {
      const logicItems: PrismQlSuggestion[] = [
        { label: 'AND', insertValue: 'AND', category: 'LOGIC' as const },
        { label: 'OR', insertValue: 'OR', category: 'LOGIC' as const },
        { label: 'ORDER BY', insertValue: 'ORDER BY', category: 'LOGIC' as const, detail: 'Sort results' }
      ];
      suggestions = logicItems.filter(k => k.label.toLowerCase().includes(filterText));
    } else if (state === 'ORDER_BY') {
      suggestions = [{ label: 'BY', insertValue: 'BY', category: 'LOGIC' as const }];
    } else if (state === 'ORDER_DIR') {
      const sortItems: PrismQlSuggestion[] = [
        { label: 'ASC', insertValue: 'ASC', category: 'SORT' as const, detail: 'Ascending' },
        { label: 'DESC', insertValue: 'DESC', category: 'SORT' as const, detail: 'Descending' },
        { label: ',', insertValue: ',', category: 'SORT' as const, detail: 'Add sort column' }
      ];
      suggestions = sortItems.filter(k => k.label.toLowerCase().includes(filterText));
    } else if (state === 'ORDER_COMMA') {
      suggestions = [{ label: ',', insertValue: ',', category: 'SORT' as const, detail: 'Add sort column' }];
    }

    return { suggestions, replaceStart, replaceEnd, dateContext, activeField: currentField, filterText, isValueState };
  }

  getHighlightTokens(input: string): PrismQlHighlightToken[] {
    const tokens = this.tokenize(input);
    const result: PrismQlHighlightToken[] = [];
    let state = 'FIELD';
    let currentField: PrismQlFieldConfig | undefined;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const upper = t.value.toUpperCase();
      let category: PrismQlHighlightCategory = 'plain';

      if (t.type === 'LPAREN' || t.type === 'RPAREN' || t.type === 'COMMA') {
        category = 'paren';
        if (state === 'IN_OPEN' && t.type === 'LPAREN') state = 'IN_VALUE';
        else if (state === 'IN_SEP' && t.type === 'COMMA') state = 'IN_VALUE';
        else if (state === 'IN_SEP' && t.type === 'RPAREN') state = 'LOGIC';
        else if (state === 'ORDER_DIR' && t.type === 'COMMA') state = 'ORDER_FIELD';
        else if (
          (state === 'VALUE' || state === 'BETWEEN_START' || state === 'BETWEEN_END') &&
          t.type === 'LPAREN' &&
          currentField?.type === 'date'
        ) {
          const endIdx = this.consumeDateExprIndex(tokens, i);
          result.push({ start: t.start, end: t.end, category: 'paren' });
          for (let k = i + 1; k <= endIdx; k++) {
            const sub = tokens[k];
            const subCat: PrismQlHighlightCategory =
              sub.type === 'RPAREN' ? 'paren' : /^TODAY/i.test(sub.value) ? 'keyword' : 'value';
            result.push({ start: sub.start, end: sub.end, category: subCat });
          }
          i = endIdx;
          state = state === 'BETWEEN_START' ? 'BETWEEN_AND' : 'LOGIC';
          continue;
        }
      } else if (state === 'FIELD') {
        currentField = this.fieldMap.get(t.value.toLowerCase());
        category = currentField ? 'field' : 'plain';
        state = 'OPERATOR';
      } else if (state === 'OPERATOR') {
        category = t.type === 'OPERATOR' ? 'operator' : 'plain';
        if (upper === 'IN' || upper === 'NOT IN') state = 'IN_OPEN';
        else if (upper === 'BETWEEN') state = 'BETWEEN_START';
        else state = 'VALUE';
      } else if (state === 'VALUE' || state === 'BETWEEN_START' || state === 'BETWEEN_END') {
        if (currentField?.type === 'date' && /^TODAY/i.test(t.value)) {
          const endIdx = this.consumeDateExprIndex(tokens, i);
          for (let k = i; k <= endIdx; k++) {
            const sub = tokens[k];
            result.push({ start: sub.start, end: sub.end, category: /^TODAY/i.test(sub.value) ? 'keyword' : 'value' });
          }
          i = endIdx;
          state = state === 'BETWEEN_START' ? 'BETWEEN_AND' : 'LOGIC';
          continue;
        }
        category = t.type === 'QUOTED' ? 'string' : 'value';
        state = state === 'BETWEEN_START' ? 'BETWEEN_AND' : 'LOGIC';
      } else if (state === 'BETWEEN_AND') {
        category = upper === 'AND' ? 'keyword' : 'plain';
        state = upper === 'AND' ? 'BETWEEN_END' : 'LOGIC';
      } else if (state === 'IN_VALUE') {
        category = t.type === 'QUOTED' ? 'string' : 'value';
        state = 'IN_SEP';
      } else if (state === 'LOGIC') {
        if (upper === 'AND' || upper === 'OR') { category = 'keyword'; state = 'FIELD'; currentField = undefined; }
        else if (upper === 'ORDER') { category = 'keyword'; state = 'ORDER_BY'; currentField = undefined; }
      } else if (state === 'ORDER_BY' && upper === 'BY') {
        category = 'keyword';
        state = 'ORDER_FIELD';
      } else if (state === 'ORDER_FIELD') {
        category = this.fieldMap.has(t.value.toLowerCase()) ? 'field' : 'plain';
        state = 'ORDER_DIR';
      } else if (state === 'ORDER_DIR' && (upper === 'ASC' || upper === 'DESC')) {
        category = 'keyword';
      }
      result.push({ start: t.start, end: t.end, category });
    }
    return result;
  }

  getClauseRanges(input: string): PrismQlClauseRange[] {
    const tokens = this.tokenize(input);
    const clauses: PrismQlClauseRange[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const upper = t.value.toUpperCase();
      if (upper === 'ORDER') break;
      if (t.type === 'LPAREN' || t.type === 'RPAREN' || t.type === 'COMMA' || upper === 'AND' || upper === 'OR') continue;

      const field = this.fieldMap.get(t.value.toLowerCase());
      const opToken = tokens[i + 1];
      if (!field || !opToken || opToken.type !== 'OPERATOR') continue;

      let endIdx = i + 2;
      const opUpper = opToken.value.toUpperCase();
      if ((opUpper === 'IN' || opUpper === 'NOT IN') && tokens[endIdx]?.type === 'LPAREN') {
        while (endIdx < tokens.length && tokens[endIdx].type !== 'RPAREN') endIdx++;
      } else if (opUpper === 'BETWEEN') {
        endIdx = this.consumeDateExprIndex(tokens, endIdx);
        if (tokens[endIdx + 1]?.value.toUpperCase() === 'AND') {
          endIdx = this.consumeDateExprIndex(tokens, endIdx + 2);
        }
      } else if (field.type === 'date') {
        endIdx = this.consumeDateExprIndex(tokens, endIdx);
      }

      if (endIdx >= tokens.length) endIdx = tokens.length - 1;
      const endTok = tokens[endIdx];
      const prev = tokens[i - 1];
      const next = tokens[endIdx + 1];
      const prevLogic = prev?.type === 'WORD' && ['AND', 'OR'].includes(prev.value.toUpperCase());
      const nextLogic = next?.type === 'WORD' && ['AND', 'OR'].includes(next.value.toUpperCase());

      clauses.push({
        index: clauses.length,
        fieldDisplayName: field.displayName,
        fieldStart: t.start,
        fieldEnd: t.end,
        clauseStart: t.start,
        clauseEnd: endTok.end,
        removeStart: prevLogic ? prev.start : t.start,
        removeEnd: !prevLogic && nextLogic ? next.end : endTok.end,
        removable: !isFieldMandatory(field)
      });
      i = endIdx;
    }
    return clauses;
  }

  private quoteIfNeeded(val: string, force = false): string {
    return force || /\s/.test(val) ? `"${val}"` : val;
  }
}
