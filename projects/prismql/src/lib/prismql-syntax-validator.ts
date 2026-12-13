import {
  OPERATORS_BY_TYPE,
  PrismQlFieldConfig,
  PrismQlSyntaxResult,
  PrismQlToken,
  PrismQlValidationError,
  isFieldMandatory,
  isValidIsoDate,
  resolveTodayOffset
} from './prismql.models';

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
    this.pos = 0;
    this.errors = [];
    this.replacements = [];
    this.usedFieldIds.clear();

    if (input.trim()) {
      for (const t of tokens) {
        if (t.unclosed) this.addError('Unclosed string literal.', t.start, t.end);
      }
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
    for (const r of sorted) {
      mappedQuery = mappedQuery.slice(0, r.start) + r.text + mappedQuery.slice(r.end);
    }

    return { isValid: this.errors.length === 0, errors: this.errors, mappedQuery };
  }

  private parseOrExpr(tokens: PrismQlToken[]): void {
    this.parseAndExpr(tokens);
    while (this.matchKeyword(tokens, 'OR')) {
      if (this.pos >= tokens.length) {
        const prev = tokens[this.pos - 1];
        this.addError('Expected a clause after "OR".', prev.start, prev.end);
        return;
      }
      this.parseAndExpr(tokens);
    }
  }

  private parseAndExpr(tokens: PrismQlToken[]): void {
    this.parsePrimary(tokens);
    while (this.matchKeyword(tokens, 'AND')) {
      if (this.pos >= tokens.length) {
        const prev = tokens[this.pos - 1];
        this.addError('Expected a clause after "AND".', prev.start, prev.end);
        return;
      }
      this.parsePrimary(tokens);
    }
  }

  private parsePrimary(tokens: PrismQlToken[]): void {
    const token = tokens[this.pos];
    if (!token) {
      const end = tokens.length ? tokens[tokens.length - 1].end : 0;
      this.addError('Expected a field name or "(".', end, end);
      return;
    }
    if (token.type === 'LPAREN') {
      const open = tokens[this.pos++];
      if (tokens[this.pos]?.type === 'RPAREN') {
        const close = tokens[this.pos++];
        this.addError('Empty parentheses "()" are not allowed.', open.start, close.end);
        return;
      }
      this.parseOrExpr(tokens);
      if (tokens[this.pos]?.type === 'RPAREN') this.pos++;
      else this.addError('Missing closing parenthesis ")".', open.start, open.end);
      return;
    }
    this.parseClause(tokens);
  }

  private parseClause(tokens: PrismQlToken[]): void {
    const fieldToken = tokens[this.pos];
    if (!fieldToken || (fieldToken.type !== 'WORD' && fieldToken.type !== 'QUOTED')) {
      this.addError(`Expected a field name, got "${fieldToken?.raw ?? 'end of query'}".`, fieldToken?.start ?? 0, fieldToken?.end ?? 0);
      this.pos++;
      return;
    }
    this.pos++;

    const field = this.fieldMap.get(fieldToken.value.toLowerCase());
    if (!field) {
      this.addError(`Unknown field "${fieldToken.value}".`, fieldToken.start, fieldToken.end);
    } else {
      this.usedFieldIds.add(field.columnId);
      this.replacements.push({
        start: fieldToken.start,
        end: fieldToken.end,
        text: field.entityName ? `${field.entityName}.${field.columnId}` : field.columnId
      });
    }

    const opToken = tokens[this.pos];
    if (!opToken) {
      this.addError(`Expected an operator after "${fieldToken.raw}".`, fieldToken.end, fieldToken.end);
      return;
    }
    const op = opToken.value.toUpperCase();
    const allowedOps = field ? OPERATORS_BY_TYPE[field.type] : [];
    if (opToken.type !== 'OPERATOR') {
      this.addError(`Expected an operator, got "${opToken.raw}".`, opToken.start, opToken.end);
      return;
    }
    if (field && !allowedOps.includes(op)) {
      this.addError(`Operator "${op}" is not valid for ${field.type} field "${field.displayName}".`, opToken.start, opToken.end);
    }
    this.pos++;

    if (op === 'IN' || op === 'NOT IN') this.parseInList(tokens, field, opToken);
    else if (op === 'BETWEEN') this.parseBetweenValue(tokens, field, opToken);
    else if (field?.type === 'date') this.parseDateExpression(tokens, field, opToken);
    else this.parseSingleValue(tokens, field, opToken);
  }

  private parseBetweenValue(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, opToken: PrismQlToken): void {
    const startRes = this.parseDateExpression(tokens, field, opToken);
    if (!this.matchKeyword(tokens, 'AND')) {
      const next = tokens[this.pos];
      this.addError('Expected "AND" between start and end dates in BETWEEN range.', next?.start ?? opToken.end, next?.end ?? opToken.end);
      return;
    }
    const endRes = this.parseDateExpression(tokens, field, tokens[this.pos - 1]);
    if (startRes?.resolved && endRes?.resolved && startRes.resolved > endRes.resolved) {
      this.addError(`Range start date (${startRes.resolved}) cannot be after end date (${endRes.resolved}).`, startRes.start, endRes.end);
    }
  }

  private parseDateExpression(
    tokens: PrismQlToken[],
    field: PrismQlFieldConfig | undefined,
    prevToken: PrismQlToken
  ): { resolved: string | null; start: number; end: number } | null {
    const tok = tokens[this.pos];
    if (!tok) {
      this.addError(`Expected a date or TODAY expression after "${prevToken.raw}".`, prevToken.end, prevToken.end);
      return null;
    }
    if (tok.type === 'LPAREN') {
      const open = tokens[this.pos++];
      const core = this.parseTodayCore(tokens, open);
      if (!core) return null;
      const close = tokens[this.pos];
      if (!close || close.type !== 'RPAREN') {
        this.addError('Expected closing ")" after TODAY expression.', close?.start ?? core.end, close?.end ?? core.end);
        return { resolved: core.resolved, start: open.start, end: core.end };
      }
      this.pos++;
      if (core.resolved) this.replacements.push({ start: open.start, end: close.end, text: `"${core.resolved}"` });
      return { resolved: core.resolved, start: open.start, end: close.end };
    }
    if (tok.type === 'WORD' && /^TODAY([+-].*)?$/i.test(tok.value)) {
      const core = this.parseTodayCore(tokens, prevToken);
      if (core?.resolved) this.replacements.push({ start: core.start, end: core.end, text: `"${core.resolved}"` });
      return core;
    }
    if (tok.type === 'WORD' || tok.type === 'QUOTED') {
      this.pos++;
      if (!isValidIsoDate(tok.value)) {
        this.addError(
          `"${tok.value}" must be a valid date (YYYY-MM-DD) or TODAY expression${field ? ` for "${field.displayName}"` : ''}.`,
          tok.start,
          tok.end
        );
        return { resolved: null, start: tok.start, end: tok.end };
      }
      return { resolved: tok.value, start: tok.start, end: tok.end };
    }
    this.addError(`Expected a date or TODAY expression, got "${tok.raw}".`, tok.start, tok.end);
    this.pos++;
    return null;
  }

  private parseTodayCore(tokens: PrismQlToken[], prevToken: PrismQlToken): { resolved: string | null; start: number; end: number } | null {
    const tok = tokens[this.pos];
    if (!tok || tok.type !== 'WORD') {
      this.addError(`Expected "TODAY", got "${tok?.raw ?? 'end of query'}".`, tok?.start ?? prevToken.end, tok?.end ?? prevToken.end);
      return null;
    }
    const compact = /^TODAY([+-])(\d+)$/i.exec(tok.value);
    if (compact) {
      this.pos++;
      return { resolved: resolveTodayOffset((compact[1] === '-' ? -1 : 1) * Number(compact[2])), start: tok.start, end: tok.end };
    }
    const trailing = /^TODAY([+-])$/i.exec(tok.value);
    if (trailing) {
      this.pos++;
      const numTok = tokens[this.pos];
      if (!numTok || !/^\d+$/.test(numTok.value)) {
        this.addError(`Expected a whole number of days after "${tok.raw}".`, numTok?.start ?? tok.end, numTok?.end ?? tok.end);
        return { resolved: null, start: tok.start, end: numTok?.end ?? tok.end };
      }
      this.pos++;
      return { resolved: resolveTodayOffset((trailing[1] === '-' ? -1 : 1) * Number(numTok.value)), start: tok.start, end: numTok.end };
    }
    if (tok.value.toUpperCase() !== 'TODAY') {
      this.addError(`Invalid TODAY expression "${tok.raw}".`, tok.start, tok.end);
      this.pos++;
      return { resolved: null, start: tok.start, end: tok.end };
    }
    this.pos++;
    const next = tokens[this.pos];
    if (next?.type === 'WORD' && /^([+-])(\d+)$/.test(next.value)) {
      this.pos++;
      return { resolved: resolveTodayOffset((next.value[0] === '-' ? -1 : 1) * Number(next.value.slice(1))), start: tok.start, end: next.end };
    }
    if (next?.type === 'WORD' && (next.value === '+' || next.value === '-')) {
      const sign = next.value === '-' ? -1 : 1;
      this.pos++;
      const numTok = tokens[this.pos];
      if (!numTok || !/^\d+$/.test(numTok.value)) {
        this.addError(`Expected a whole number of days after "${next.value}".`, numTok?.start ?? next.end, numTok?.end ?? next.end);
        return { resolved: null, start: tok.start, end: numTok?.end ?? next.end };
      }
      this.pos++;
      return { resolved: resolveTodayOffset(sign * Number(numTok.value)), start: tok.start, end: numTok.end };
    }
    return { resolved: resolveTodayOffset(0), start: tok.start, end: tok.end };
  }

  private parseSingleValue(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, prevToken: PrismQlToken): void {
    const val = tokens[this.pos];
    if (!val) {
      this.addError(`Expected a value after "${prevToken.raw}".`, prevToken.end, prevToken.end);
      return;
    }
    if (val.type !== 'WORD' && val.type !== 'QUOTED') {
      this.addError(`Expected a value, got "${val.raw}".`, val.start, val.end);
      return;
    }
    this.pos++;
    if (field) this.validateValue(field, val);
  }

  private parseInList(tokens: PrismQlToken[], field: PrismQlFieldConfig | undefined, opToken: PrismQlToken): void {
    const open = tokens[this.pos];
    if (!open || open.type !== 'LPAREN') {
      this.addError(`Expected "(" after "${opToken.raw}".`, open?.start ?? opToken.end, open?.end ?? opToken.end);
      return;
    }
    this.pos++;
    if (tokens[this.pos]?.type === 'RPAREN') {
      const close = tokens[this.pos++];
      this.addError(`"${opToken.raw} ()" list cannot be empty.`, open.start, close.end);
      return;
    }
    while (this.pos < tokens.length) {
      const val = tokens[this.pos];
      if (val.type !== 'WORD' && val.type !== 'QUOTED') {
        this.addError(`Expected a value in list, got "${val.raw}".`, val.start, val.end);
        return;
      }
      this.pos++;
      if (field) this.validateValue(field, val);
      const next = tokens[this.pos];
      if (next?.type === 'COMMA') { this.pos++; continue; }
      if (next?.type === 'RPAREN') { this.pos++; return; }
      this.addError('Expected "," or ")" in list.', next?.start ?? val.end, next?.end ?? val.end);
      return;
    }
    this.addError('Unclosed "(" in IN list.', open.start, open.end);
  }

  private parseOrderBy(tokens: PrismQlToken[]): void {
    if (!this.matchKeyword(tokens, 'BY')) {
      const prev = tokens[this.pos - 1];
      this.addError('Expected "BY" after "ORDER".', prev.start, prev.end);
      return;
    }
    const usedSortFields = new Set<string>();
    while (this.pos < tokens.length) {
      const fieldTok = tokens[this.pos];
      if (!fieldTok || (fieldTok.type !== 'WORD' && fieldTok.type !== 'QUOTED')) {
        this.addError('Expected a field name in ORDER BY.', fieldTok?.start ?? 0, fieldTok?.end ?? 0);
        return;
      }
      this.pos++;
      const field = this.fieldMap.get(fieldTok.value.toLowerCase());
      if (!field) {
        this.addError(`Unknown field "${fieldTok.value}" in ORDER BY.`, fieldTok.start, fieldTok.end);
      } else if (field.sortable === false) {
        this.addError(`Field "${field.displayName}" is not sortable.`, fieldTok.start, fieldTok.end);
      } else if (usedSortFields.has(field.columnId.toLowerCase())) {
        this.addError(
          `Field "${field.displayName}" cannot be used more than once in ORDER BY.`,
          fieldTok.start,
          fieldTok.end
        );
      } else {
        usedSortFields.add(field.columnId.toLowerCase());
        this.replacements.push({
          start: fieldTok.start,
          end: fieldTok.end,
          text: field.entityName ? `${field.entityName}.${field.columnId}` : field.columnId
        });
      }
      const dir = tokens[this.pos];
      if (dir?.type === 'WORD') {
        if (['ASC', 'DESC'].includes(dir.value.toUpperCase())) {
          this.pos++;
        } else if (tokens[this.pos]?.type !== 'COMMA') {
          this.addError(
            `Invalid sort direction "${dir.raw}" for field "${field?.displayName ?? fieldTok.value}".`,
            dir.start,
            dir.end
          );
          this.pos++;
        }
      }
      if (tokens[this.pos]?.type === 'COMMA') { this.pos++; continue; }
      break;
    }
  }

  private validateValue(field: PrismQlFieldConfig, token: PrismQlToken): void {
    if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(token.value)) {
      this.addError(`"${token.value}" is not a valid number for "${field.displayName}".`, token.start, token.end);
    } else if (field.type === 'string' && field.regex) {
      try {
        if (!new RegExp(field.regex).test(token.value)) {
          this.addError(field.regexErrorMessage || `"${token.value}" does not match required format.`, token.start, token.end);
        }
      } catch {
        this.addError(`Invalid regex configured for "${field.displayName}".`, token.start, token.end);
      }
    }
  }

  private matchKeyword(tokens: PrismQlToken[], keyword: string): boolean {
    const t = tokens[this.pos];
    if (t?.type === 'WORD' && t.value.toUpperCase() === keyword) {
      this.pos++;
      return true;
    }
    return false;
  }

  private addError(message: string, start: number, end: number): void {
    this.errors.push({ message, start, end });
  }
}
