import { PrismQlFieldConfig, PrismQlSyntaxResult, PrismQlToken, PrismQlValidationError, OPERATORS_BY_TYPE, isFieldMandatory, isValidIsoDate, resolveTodayOffset } from './prismql.models';

export class PrismQlSyntaxValidator {
  private pos = 0;
  private errors: PrismQlValidationError[] = [];
  private replacements: Array<{ start: number; end: number; text: string }> = [];
  private usedFieldIds = new Set<string>();
  private fieldMap = new Map<string, PrismQlFieldConfig>();

  constructor(private fields: PrismQlFieldConfig[]) {
    for (const f of fields) {
      this.fieldMap.set(f.displayName.toLowerCase(), f);
      this.fieldMap.set(f.columnId.toLowerCase(), f);
      if (f.entityName) this.fieldMap.set(`${f.entityName}.${f.columnId}`.toLowerCase(), f);
    }
  }

  validate(input: string, tokens: PrismQlToken[]): PrismQlSyntaxResult {
    this.pos = 0; this.errors = []; this.replacements = []; this.usedFieldIds.clear();
    if (input.trim()) {
      for (const t of tokens) if (t.unclosed) this.addError('Unclosed string literal.', t.start, t.end);
      this.parseOrExpr(tokens);
      if (this.matchKeyword(tokens, 'ORDER')) this.parseOrderBy(tokens);
      if (this.pos < tokens.length) {
        const extra = tokens[this.pos];
        this.addError(`Unexpected token "${extra.raw}". Expected AND, OR, or ORDER BY.`, extra.start, extra.end);
      }
    }
    for (const field of this.fields) {
      if (isFieldMandatory(field) && !this.usedFieldIds.has(field.columnId)) {
        this.addError(`Mandatory field "${field.displayName}" cannot be removed.`, 0, 0);
      }
    }
    const sorted = [...this.replacements].sort((a, b) => b.start - a.start);
    let mappedQuery = input;
    for (const r of sorted) mappedQuery = mappedQuery.slice(0, r.start) + r.text + mappedQuery.slice(r.end);
    return { isValid: this.errors.length === 0, errors: this.errors, mappedQuery };
  }

  private parseOrExpr(tokens: PrismQlToken[]): void {
    this.parseAndExpr(tokens);
    while (this.matchKeyword(tokens, 'OR')) {
      if (this.pos >= tokens.length) { const p = tokens[this.pos - 1]; this.addError('Expected a clause after "OR".', p.start, p.end); return; }
      this.parseAndExpr(tokens);
    }
  }

  private parseAndExpr(tokens: PrismQlToken[]): void {
    this.parsePrimary(tokens);
    while (this.matchKeyword(tokens, 'AND')) {
      if (this.pos >= tokens.length) { const p = tokens[this.pos - 1]; this.addError('Expected a clause after "AND".', p.start, p.end); return; }
      this.parsePrimary(tokens);
    }
  }

  private parsePrimary(tokens: PrismQlToken[]): void {
    const tok = tokens[this.pos];
    if (!tok) { const end = tokens.length ? tokens[tokens.length - 1].end : 0; this.addError('Expected a field name or "(".', end, end); return; }
    if (tok.type === 'LPAREN') {
      const open = tokens[this.pos++];
      if (tokens[this.pos]?.type === 'RPAREN') { const close = tokens[this.pos++]; this.addError('Empty parentheses "()" are not allowed.', open.start, close.end); return; }
      this.parseOrExpr(tokens);
      if (tokens[this.pos]?.type === 'RPAREN') this.pos++;
      else this.addError('Missing closing parenthesis ")".', open.start, open.end);
      return;
    }
    this.parseClause(tokens);
  }

  private parseClause(tokens: PrismQlToken[]): void {
    const ft = tokens[this.pos];
    if (!ft || (ft.type !== 'WORD' && ft.type !== 'QUOTED')) { this.addError(`Expected a field name.`, ft?.start ?? 0, ft?.end ?? 0); this.pos++; return; }
    this.pos++;
    const field = this.fieldMap.get(ft.value.toLowerCase());
    if (!field) this.addError(`Unknown field "${ft.value}".`, ft.start, ft.end);
    else { this.usedFieldIds.add(field.columnId); this.replacements.push({ start: ft.start, end: ft.end, text: field.entityName ? `${field.entityName}.${field.columnId}` : field.columnId }); }
    const opTok = tokens[this.pos];
    if (!opTok) { this.addError(`Expected an operator after "${ft.raw}".`, ft.end, ft.end); return; }
    const op = opTok.value.toUpperCase();
    if (opTok.type !== 'OPERATOR') { this.addError(`Expected an operator, got "${opTok.raw}".`, opTok.start, opTok.end); return; }
    if (field && !OPERATORS_BY_TYPE[field.type].includes(op)) this.addError(`Operator "${op}" is not valid for ${field.type} field "${field.displayName}".`, opTok.start, opTok.end);
    this.pos++;
    if (op === 'IN' || op === 'NOT IN') this.parseInList(tokens, field, opTok);
    else if (op === 'BETWEEN') this.parseBetween(tokens, field, opTok);
    else if (field?.type === 'date') this.parseDate(tokens, field, opTok);
    else this.parseValue(tokens, field, opTok);
  }

  private parseBetween(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, opTok: PrismQlToken): void {
    const s = this.parseDate(tokens, field, opTok);
    if (!this.matchKeyword(tokens, 'AND')) { const n = tokens[this.pos]; this.addError('Expected "AND" in BETWEEN range.', n?.start ?? opTok.end, n?.end ?? opTok.end); return; }
    const e = this.parseDate(tokens, field, tokens[this.pos - 1]);
    if (s?.resolved && e?.resolved && s.resolved > e.resolved) this.addError(`Range start date (${s.resolved}) cannot be after end date (${e.resolved}).`, s.start, e.end);
  }

  private parseDate(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, prev: PrismQlToken): { resolved: string | null; start: number; end: number } | null {
    const tok = tokens[this.pos];
    if (!tok) { this.addError(`Expected a date or TODAY expression after "${prev.raw}".`, prev.end, prev.end); return null; }
    if (tok.type === 'LPAREN') {
      const open = tokens[this.pos++];
      const core = this.parseTodayCore(tokens, open);
      if (!core) return null;
      const close = tokens[this.pos];
      if (!close || close.type !== 'RPAREN') { this.addError('Expected closing ")" after TODAY expression.', close?.start ?? core.end, close?.end ?? core.end); return { resolved: core.resolved, start: open.start, end: core.end }; }
      this.pos++;
      if (core.resolved) this.replacements.push({ start: open.start, end: close.end, text: `"${core.resolved}"` });
      return { resolved: core.resolved, start: open.start, end: close.end };
    }
    if (tok.type === 'WORD' && /^TODAY([+-].*)?$/i.test(tok.value)) {
      const core = this.parseTodayCore(tokens, prev);
      if (core?.resolved) this.replacements.push({ start: core.start, end: core.end, text: `"${core.resolved}"` });
      return core;
    }
    if (tok.type === 'WORD' || tok.type === 'QUOTED') {
      this.pos++;
      if (!isValidIsoDate(tok.value)) { this.addError(`"${tok.value}" must be a valid date (YYYY-MM-DD) or TODAY expression${field ? ` for "${field.displayName}"` : ''}.`, tok.start, tok.end); return { resolved: null, start: tok.start, end: tok.end }; }
      return { resolved: tok.value, start: tok.start, end: tok.end };
    }
    this.addError(`Expected a date or TODAY expression, got "${tok.raw}".`, tok.start, tok.end); this.pos++; return null;
  }

  private parseTodayCore(tokens: PrismQlToken[], prev: PrismQlToken): { resolved: string | null; start: number; end: number } | null {
    const tok = tokens[this.pos];
    if (!tok || tok.type !== 'WORD') { this.addError('Expected "TODAY".', tok?.start ?? prev.end, tok?.end ?? prev.end); return null; }
    const compact = /^TODAY([+-])(\d+)$/i.exec(tok.value);
    if (compact) { this.pos++; return { resolved: resolveTodayOffset((compact[1] === '-' ? -1 : 1) * Number(compact[2])), start: tok.start, end: tok.end }; }
    if (tok.value.toUpperCase() !== 'TODAY') { this.addError(`Invalid TODAY expression "${tok.raw}".`, tok.start, tok.end); this.pos++; return { resolved: null, start: tok.start, end: tok.end }; }
    this.pos++;
    const next = tokens[this.pos];
    if (next?.type === 'WORD' && /^([+-])(\d+)$/.test(next.value)) { this.pos++; return { resolved: resolveTodayOffset((next.value[0] === '-' ? -1 : 1) * Number(next.value.slice(1))), start: tok.start, end: next.end }; }
    if (next?.type === 'WORD' && (next.value === '+' || next.value === '-')) {
      const sign = next.value === '-' ? -1 : 1; this.pos++;
      const num = tokens[this.pos];
      if (!num || !/^\d+$/.test(num.value)) { this.addError('Expected whole number of days.', num?.start ?? next.end, num?.end ?? next.end); return { resolved: null, start: tok.start, end: num?.end ?? next.end }; }
      this.pos++; return { resolved: resolveTodayOffset(sign * Number(num.value)), start: tok.start, end: num.end };
    }
    return { resolved: resolveTodayOffset(0), start: tok.start, end: tok.end };
  }

  private parseValue(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, prev: PrismQlToken): void {
    const val = tokens[this.pos];
    if (!val || (val.type !== 'WORD' && val.type !== 'QUOTED')) { this.addError(`Expected a value after "${prev.raw}".`, val?.start ?? prev.end, val?.end ?? prev.end); return; }
    this.pos++;
    if (field) this.validateValue(field, val);
  }

  private parseInList(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, opTok: PrismQlToken): void {
    const open = tokens[this.pos];
    if (!open || open.type !== 'LPAREN') { this.addError(`Expected "(" after "${opTok.raw}".`, open?.start ?? opTok.end, open?.end ?? opTok.end); return; }
    this.pos++;
    if (tokens[this.pos]?.type === 'RPAREN') { const c = tokens[this.pos++]; this.addError(`"${opTok.raw} ()" list cannot be empty.`, open.start, c.end); return; }
    while (this.pos < tokens.length) {
      const val = tokens[this.pos];
      if (val.type !== 'WORD' && val.type !== 'QUOTED') { this.addError('Expected a value in list.', val.start, val.end); return; }
      this.pos++; if (field) this.validateValue(field, val);
      const next = tokens[this.pos];
      if (next?.type === 'COMMA') { this.pos++; continue; }
      if (next?.type === 'RPAREN') { this.pos++; return; }
      this.addError('Expected "," or ")" in list.', next?.start ?? val.end, next?.end ?? val.end); return;
    }
    this.addError('Unclosed "(" in IN list.', open.start, open.end);
  }

  private parseOrderBy(tokens: PrismQlToken[]): void {
    if (!this.matchKeyword(tokens, 'BY')) { const p = tokens[this.pos - 1]; this.addError('Expected "BY" after "ORDER".', p.start, p.end); return; }
    while (this.pos < tokens.length) {
      const ft = tokens[this.pos];
      if (!ft || (ft.type !== 'WORD' && ft.type !== 'QUOTED')) { this.addError('Expected field in ORDER BY.', ft?.start ?? 0, ft?.end ?? 0); return; }
      this.pos++;
      const f = this.fieldMap.get(ft.value.toLowerCase());
      if (!f) this.addError(`Unknown field "${ft.value}" in ORDER BY.`, ft.start, ft.end);
      else this.replacements.push({ start: ft.start, end: ft.end, text: f.entityName ? `${f.entityName}.${f.columnId}` : f.columnId });
      const dir = tokens[this.pos];
      if (dir?.type === 'WORD' && ['ASC', 'DESC'].includes(dir.value.toUpperCase())) this.pos++;
      if (tokens[this.pos]?.type === 'COMMA') { this.pos++; continue; }
      break;
    }
  }

  private validateValue(field: PrismQlFieldConfig, tok: PrismQlToken): void {
    if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(tok.value)) this.addError(`"${tok.value}" is not a valid number.`, tok.start, tok.end);
    else if (field.type === 'string' && field.regex && !new RegExp(field.regex).test(tok.value)) this.addError(field.regexErrorMessage || `"${tok.value}" does not match required format.`, tok.start, tok.end);
  }

  private matchKeyword(tokens: PrismQlToken[], kw: string): boolean { const t = tokens[this.pos]; if (t?.type === 'WORD' && t.value.toUpperCase() === kw) { this.pos++; return true; } return false; }
  private addError(message: string, start: number, end: number): void { this.errors.push({ message, start, end }); }
}
