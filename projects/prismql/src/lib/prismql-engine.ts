import { PrismQlClauseRange, PrismQlDatePickerContext, PrismQlFieldConfig, PrismQlHighlightCategory, PrismQlHighlightToken, PrismQlSuggestion, PrismQlSyntaxResult, PrismQlToken, OPERATORS_BY_TYPE, isFieldMandatory } from './prismql.models';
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
      const start = i; const ch = input[i];
      if (ch === '(') { tokens.push({ type: 'LPAREN', value: '(', raw: '(', start, end: ++i }); continue; }
      if (ch === ')') { tokens.push({ type: 'RPAREN', value: ')', raw: ')', start, end: ++i }); continue; }
      if (ch === ',') { tokens.push({ type: 'COMMA', value: ',', raw: ',', start, end: ++i }); continue; }
      if (ch === '"' || ch === "'") {
        const q = ch; i++; let val = '';
        while (i < input.length && input[i] !== q) val += input[i++];
        const unclosed = i >= input.length; if (!unclosed) i++;
        tokens.push({ type: 'QUOTED', value: val, raw: input.slice(start, i), start, end: i, unclosed }); continue;
      }
      const two = input.slice(i, i + 2);
      if (['!=', '>=', '<=', '!~'].includes(two)) { i += 2; tokens.push({ type: 'OPERATOR', value: two, raw: two, start, end: i }); continue; }
      if (['=', '>', '<', '~'].includes(ch)) { i++; tokens.push({ type: 'OPERATOR', value: ch, raw: ch, start, end: i }); continue; }
      while (i < input.length && !/[\s()=<>!~,"']/.test(input[i])) i++;
      const word = input.slice(start, i);
      tokens.push({ type: 'WORD', value: word, raw: word, start, end: i });
    }
    const merged: PrismQlToken[] = [];
    for (let j = 0; j < tokens.length; j++) {
      const c = tokens[j]; const n = tokens[j + 1]; const u = c.value.toUpperCase();
      if (c.type === 'WORD' && u === 'NOT' && n?.type === 'WORD' && n.value.toUpperCase() === 'IN') { merged.push({ type: 'OPERATOR', value: 'NOT IN', raw: input.slice(c.start, n.end), start: c.start, end: n.end }); j++; }
      else if (c.type === 'WORD' && (u === 'IN' || u === 'BETWEEN')) merged.push({ ...c, type: 'OPERATOR', value: u });
      else merged.push(c);
    }
    return merged;
  }

  validateAndMap(input: string): PrismQlSyntaxResult { return this.validator.validate(input, this.tokenize(input)); }

  private consumeDateExprIndex(tokens: PrismQlToken[], startIdx: number): number {
    const t = tokens[startIdx]; if (!t) return startIdx;
    if (t.type === 'LPAREN') { let idx = startIdx + 1; while (idx < tokens.length && tokens[idx].type !== 'RPAREN') idx++; return Math.min(idx, tokens.length - 1); }
    if (t.type === 'WORD' && t.value.toUpperCase() === 'TODAY') {
      const next = tokens[startIdx + 1];
      if (next?.type === 'WORD' && /^[+-]\d+$/.test(next.value)) return startIdx + 1;
      if (next?.type === 'WORD' && (next.value === '+' || next.value === '-')) return tokens[startIdx + 2] ? startIdx + 2 : startIdx + 1;
    }
    return startIdx;
  }

  getSuggestions(input: string, cursorPos: number): { suggestions: PrismQlSuggestion[]; replaceStart: number; replaceEnd: number; dateContext: PrismQlDatePickerContext | null; activeField?: PrismQlFieldConfig; filterText: string; isValueState: boolean; } {
    const allTokens = this.tokenize(input);
    let state = 'FIELD'; let currentField: PrismQlFieldConfig | undefined;
    let replaceStart = cursorPos; let replaceEnd = cursorPos; let filterText = '';
    for (let i = 0; i < allTokens.length; i++) {
      const t = allTokens[i]; const u = t.value.toUpperCase();
      if (cursorPos < t.start) break;
      if ((state === 'VALUE' || state === 'BETWEEN_END') && currentField?.type === 'date') {
        const endIdx = this.consumeDateExprIndex(allTokens, i);
        if (cursorPos <= allTokens[endIdx].end) { replaceStart = t.start; replaceEnd = allTokens[endIdx].end; break; }
        i = endIdx; state = 'LOGIC'; continue;
      }
      if (state === 'BETWEEN_START' && currentField?.type === 'date') {
        const endIdx = this.consumeDateExprIndex(allTokens, i);
        if (cursorPos <= allTokens[endIdx].end) { replaceStart = t.start; replaceEnd = allTokens[endIdx].end; break; }
        i = endIdx; state = 'BETWEEN_AND'; continue;
      }
      const structural = (state === 'FIELD' && t.type === 'LPAREN') || (state === 'IN_OPEN' && t.type === 'LPAREN') || (state === 'IN_SEP' && (t.type === 'COMMA' || t.type === 'RPAREN')) || (state === 'LOGIC' && t.type === 'RPAREN');
      if (!structural && cursorPos <= t.end) { replaceStart = t.start; replaceEnd = t.end; filterText = input.slice(t.start, cursorPos).replace(/^["']|["']$/g, '').toLowerCase(); break; }
      if (state === 'FIELD') { if (t.type === 'LPAREN') continue; currentField = this.fieldMap.get(t.value.toLowerCase()); state = 'OPERATOR'; }
      else if (state === 'OPERATOR') state = u === 'IN' || u === 'NOT IN' ? 'IN_OPEN' : u === 'BETWEEN' ? 'BETWEEN_START' : 'VALUE';
      else if (state === 'VALUE') state = 'LOGIC';
      else if (state === 'BETWEEN_AND') state = u === 'AND' ? 'BETWEEN_END' : 'LOGIC';
      else if (state === 'IN_OPEN') state = t.type === 'LPAREN' ? 'IN_VALUE' : 'LOGIC';
      else if (state === 'IN_VALUE') state = 'IN_SEP';
      else if (state === 'IN_SEP') state = t.type === 'COMMA' ? 'IN_VALUE' : 'LOGIC';
      else if (state === 'LOGIC') { if (u === 'AND' || u === 'OR') { state = 'FIELD'; currentField = undefined; } else if (u === 'ORDER') { state = 'ORDER_BY'; currentField = undefined; } }
      else if (state === 'ORDER_BY' && u === 'BY') state = 'ORDER_FIELD';
      else if (state === 'ORDER_FIELD') state = 'ORDER_DIR';
      else if (state === 'ORDER_DIR') state = t.type === 'COMMA' ? 'ORDER_FIELD' : 'ORDER_COMMA';
      else if (state === 'ORDER_COMMA' && t.type === 'COMMA') state = 'ORDER_FIELD';
    }
    let suggestions: PrismQlSuggestion[] = []; let dateContext: PrismQlDatePickerContext | null = null;
    const isValueState = state === 'VALUE' || state === 'IN_VALUE';
    if (state === 'FIELD' || state === 'ORDER_FIELD') suggestions = this.fields.filter(f => f.displayName.toLowerCase().includes(filterText) || f.columnId.toLowerCase().includes(filterText)).map(f => ({ label: f.displayName, insertValue: /\s/.test(f.displayName) ? `"${f.displayName}"` : f.displayName, category: 'FIELD' as const, detail: f.type }));
    else if (state === 'OPERATOR' && currentField) suggestions = OPERATORS_BY_TYPE[currentField.type].filter(op => op.toLowerCase().includes(filterText)).map(op => ({ label: op, insertValue: op === 'IN' || op === 'NOT IN' ? `${op} (` : op, category: 'OPERATOR' as const }));
    else if (state === 'VALUE' && currentField?.type === 'date') dateContext = { field: currentField, mode: 'single', replaceStart, replaceEnd };
    else if (state === 'BETWEEN_START' && currentField?.type === 'date') dateContext = { field: currentField, mode: 'range', replaceStart, replaceEnd };
    else if (state === 'BETWEEN_AND') suggestions = [{ label: 'AND', insertValue: 'AND', category: 'LOGIC' as const }];
    else if (state === 'BETWEEN_END' && currentField?.type === 'date') dateContext = { field: currentField, mode: 'single', replaceStart, replaceEnd };
    else if (isValueState && currentField?.suggestList?.length) suggestions = currentField.suggestList.filter(v => v.toLowerCase().includes(filterText)).map(v => ({ label: v, insertValue: currentField!.type === 'number' ? v : `"${v}"`, category: 'VALUE' as const }));
    else if (state === 'LOGIC') suggestions = ([{ label: 'AND', insertValue: 'AND', category: 'LOGIC' as const }, { label: 'OR', insertValue: 'OR', category: 'LOGIC' as const }, { label: 'ORDER BY', insertValue: 'ORDER BY', category: 'LOGIC' as const, detail: 'Sort results' }] as PrismQlSuggestion[]).filter(k => k.label.toLowerCase().includes(filterText));
    else if (state === 'ORDER_BY') suggestions = [{ label: 'BY', insertValue: 'BY', category: 'LOGIC' as const }];
    else if (state === 'ORDER_DIR') suggestions = ([{ label: 'ASC', insertValue: 'ASC', category: 'SORT' as const }, { label: 'DESC', insertValue: 'DESC', category: 'SORT' as const }, { label: ',', insertValue: ',', category: 'SORT' as const }] as PrismQlSuggestion[]).filter(k => k.label.toLowerCase().includes(filterText));
    return { suggestions, replaceStart, replaceEnd, dateContext, activeField: currentField, filterText, isValueState };
  }

  getHighlightTokens(input: string): PrismQlHighlightToken[] {
    const tokens = this.tokenize(input); const res: PrismQlHighlightToken[] = [];
    let state = 'FIELD'; let currentField: PrismQlFieldConfig | undefined;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]; const u = t.value.toUpperCase(); let cat: PrismQlHighlightCategory = 'plain';
      if (t.type === 'LPAREN' || t.type === 'RPAREN' || t.type === 'COMMA') { cat = 'paren'; if (state === 'IN_OPEN' && t.type === 'LPAREN') state = 'IN_VALUE'; else if (state === 'IN_SEP' && t.type === 'COMMA') state = 'IN_VALUE'; else if (state === 'IN_SEP' && t.type === 'RPAREN') state = 'LOGIC'; }
      else if (state === 'FIELD') { currentField = this.fieldMap.get(t.value.toLowerCase()); cat = currentField ? 'field' : 'plain'; state = 'OPERATOR'; }
      else if (state === 'OPERATOR') { cat = t.type === 'OPERATOR' ? 'operator' : 'plain'; state = u === 'IN' || u === 'NOT IN' ? 'IN_OPEN' : u === 'BETWEEN' ? 'BETWEEN_START' : 'VALUE'; }
      else if (state === 'VALUE' || state === 'BETWEEN_START' || state === 'BETWEEN_END') { cat = /^TODAY/i.test(t.value) ? 'keyword' : t.type === 'QUOTED' ? 'string' : 'value'; state = state === 'BETWEEN_START' ? 'BETWEEN_AND' : 'LOGIC'; }
      else if (state === 'BETWEEN_AND') { cat = u === 'AND' ? 'keyword' : 'plain'; state = u === 'AND' ? 'BETWEEN_END' : 'LOGIC'; }
      else if (state === 'IN_VALUE') { cat = t.type === 'QUOTED' ? 'string' : 'value'; state = 'IN_SEP'; }
      else if (state === 'LOGIC') { if (u === 'AND' || u === 'OR') { cat = 'keyword'; state = 'FIELD'; } else if (u === 'ORDER') { cat = 'keyword'; state = 'ORDER_BY'; } }
      else if (state === 'ORDER_BY' && u === 'BY') { cat = 'keyword'; state = 'ORDER_FIELD'; }
      else if (state === 'ORDER_FIELD') { cat = this.fieldMap.has(t.value.toLowerCase()) ? 'field' : 'plain'; state = 'ORDER_DIR'; }
      else if (state === 'ORDER_DIR' && (u === 'ASC' || u === 'DESC')) cat = 'keyword';
      res.push({ start: t.start, end: t.end, category: cat });
    }
    return res;
  }

  getClauseRanges(input: string): PrismQlClauseRange[] {
    const tokens = this.tokenize(input); const clauses: PrismQlClauseRange[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]; const u = t.value.toUpperCase();
      if (u === 'ORDER') break;
      if (t.type === 'LPAREN' || t.type === 'RPAREN' || t.type === 'COMMA' || u === 'AND' || u === 'OR') continue;
      const field = this.fieldMap.get(t.value.toLowerCase()); const opTok = tokens[i + 1];
      if (!field || !opTok || opTok.type !== 'OPERATOR') continue;
      let endIdx = i + 2; const opU = opTok.value.toUpperCase();
      if ((opU === 'IN' || opU === 'NOT IN') && tokens[endIdx]?.type === 'LPAREN') while (endIdx < tokens.length && tokens[endIdx].type !== 'RPAREN') endIdx++;
      else if (opU === 'BETWEEN') { endIdx = this.consumeDateExprIndex(tokens, endIdx); if (tokens[endIdx + 1]?.value.toUpperCase() === 'AND') endIdx = this.consumeDateExprIndex(tokens, endIdx + 2); }
      else if (field.type === 'date') endIdx = this.consumeDateExprIndex(tokens, endIdx);
      if (endIdx >= tokens.length) endIdx = tokens.length - 1;
      const endTok = tokens[endIdx]; const prev = tokens[i - 1]; const next = tokens[endIdx + 1];
      const prevL = prev?.type === 'WORD' && ['AND', 'OR'].includes(prev.value.toUpperCase());
      const nextL = next?.type === 'WORD' && ['AND', 'OR'].includes(next.value.toUpperCase());
      clauses.push({ index: clauses.length, fieldDisplayName: field.displayName, fieldStart: t.start, fieldEnd: t.end, clauseStart: t.start, clauseEnd: endTok.end, removeStart: prevL ? prev.start : t.start, removeEnd: !prevL && nextL ? next.end : endTok.end, removable: !isFieldMandatory(field) });
      i = endIdx;
    }
    return clauses;
  }
}
