package com.prismql.parser;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Default implementation of {@link PrismQlParserApi}.
 *
 * <p>This parser tokenizes PrismQL text, validates field names, operators, values, regexes, and
 * mandatory fields, and produces mapped, JPQL, criteria, and sort results.</p>
 */
public class PrismQlParser implements PrismQlParserApi {
    private final Map<String, FieldDefinition> fields = new LinkedHashMap<>();
    private final List<ValidationIssue> issues = new ArrayList<>();
    private final List<Criterion> criteria = new ArrayList<>();
    private final List<SortCriterion> sortCriteria = new ArrayList<>();
    private final Map<String, Object> parameters = new LinkedHashMap<>();
    private final Map<String, String> entityAliases;
    private final String baseQuery;
    private List<Token> tokens;
    private int position;

    public PrismQlParser(List<FieldDefinition> fieldDefinitions) {
        this(fieldDefinitions, Map.of(), null);
    }

    public PrismQlParser(FieldSource fieldSource) {
        this(fieldSource.getFields());
    }

    public static Builder builder() {
        return new Builder();
    }

    PrismQlParser(List<FieldDefinition> fieldDefinitions,
                  Map<String, String> entityAliases,
                  String baseQuery) {
        this.entityAliases = Map.copyOf(entityAliases);
        this.baseQuery = baseQuery == null ? null : baseQuery.trim();
        for (FieldDefinition field : fieldDefinitions) {
            fields.put(field.displayName().toLowerCase(Locale.ROOT), field);
            fields.putIfAbsent(field.columnId().toLowerCase(Locale.ROOT), field);
            if (field.entityName() != null && !field.entityName().isBlank()) {
                fields.put((field.entityName() + "." + field.columnId()).toLowerCase(Locale.ROOT), field);
            }
        }
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public PrismQlParseResult parse(String query) {
        issues.clear();
        criteria.clear();
        sortCriteria.clear();
        parameters.clear();
        position = 0;
        String input = query == null ? "" : query;
        tokens = tokenize(input);
        for (Token token : tokens) {
            if (token.unclosed()) {
                issue("Unclosed string literal.", token.start(), token.end());
            }
        }

        String where = input.isBlank() ? "" : parseOrExpression();
        if (position < tokens.size()) {
            Token token = tokens.get(position);
            if (keyword(token, "ORDER")) {
                position++;
                parseOrderBy();
            } else if (token.value().equalsIgnoreCase("BY") && position > 0
                    && keyword(tokens.get(position - 1), "ORDER")) {
                parseOrderBy();
            } else {
                issue("Unexpected token \"" + token.raw() + "\". Expected AND, OR, or ORDER BY.",
                        token.start(), token.end());
            }
        }

        for (FieldDefinition field : fields.values()) {
            if (!field.isMandatory()) {
                continue;
            }
            boolean used = criteria.stream().anyMatch(c -> c.columnName().equals(field.columnId()));
            if (!used) {
                issue("Mandatory field \"" + field.displayName() + "\" is missing.", 0, 0);
            }
        }

        String mapped = applyFieldMappings(input);
        String jpqlOrder = sortCriteria.stream()
                .map(s -> {
                    FieldDefinition field = fields.values().stream()
                            .filter(candidate -> candidate.columnId().equalsIgnoreCase(s.columnName()))
                            .findFirst()
                            .orElse(null);
                    if (field == null) return s.columnName() + " " + s.direction();
                    String qualifier = field.entityName() == null || field.entityName().isBlank()
                            ? null
                            : entityAliases.getOrDefault(field.entityName(), field.entityName());
                    return (qualifier == null ? field.columnId() : qualifier + "." + field.columnId())
                            + " " + s.direction();
                })
                .reduce((a, b) -> a + ", " + b)
                .orElse("");
        FilterExpression filterExpression = buildFilterExpression(input);
        return new PrismQlParseResult(input, mapped, where, jpqlOrder,
                List.copyOf(issues), List.copyOf(criteria), List.copyOf(sortCriteria),
                filterExpression, Map.copyOf(parameters), baseQuery,
                Map.copyOf(entityAliases));
    }

    private String parseOrExpression() {
        String result = parseAndExpression();
        while (peekKeyword("OR")) {
            position++;
            requireOperandAfter("OR");
            result += " OR " + parseAndExpression();
        }
        return result;
    }

    private String parseAndExpression() {
        String result = parsePrimary();
        while (peekKeyword("AND")) {
            position++;
            requireOperandAfter("AND");
            result += " AND " + parsePrimary();
        }
        return result;
    }

    private String parsePrimary() {
        Token token = peek();
        if (token == null) {
            issue("Expected a field name or \"(\".", 0, 0);
            return "";
        }
        if (token.type() == TokenType.LPAREN) {
            position++;
            if (peekType(TokenType.RPAREN)) {
                Token close = peek();
                issue("Empty parentheses \"()\" are not allowed.", token.start(), close.end());
                position++;
                return "";
            }
            String value = parseOrExpression();
            if (peekType(TokenType.RPAREN)) {
                position++;
            } else {
                issue("Missing closing parenthesis \")\".", token.start(), token.end());
            }
            return "(" + value + ")";
        }
        return parseClause();
    }

    private String parseClause() {
        Token fieldToken = peek();
        if (fieldToken == null || (fieldToken.type() != TokenType.WORD
                && fieldToken.type() != TokenType.QUOTED)) {
            issue("Expected a field name.", 0, 0);
            return "";
        }
        position++;
        FieldDefinition field = fields.get(fieldToken.value().toLowerCase(Locale.ROOT));
        if (field == null) {
            issue("Unknown field \"" + fieldToken.value() + "\".", fieldToken.start(), fieldToken.end());
        }

        Token operator = peek();
        if (operator == null || operator.type() != TokenType.OPERATOR) {
            issue("Expected an operator after \"" + fieldToken.raw() + "\".",
                    operator == null ? fieldToken.end() : operator.start(),
                    operator == null ? fieldToken.end() : operator.end());
            return "";
        }
        position++;
        String op = operator.value().toUpperCase(Locale.ROOT);
        if (field != null && !field.type().operators().contains(op)) {
            issue("Operator \"" + op + "\" is not valid for " + field.type().name().toLowerCase(Locale.ROOT)
                    + " field \"" + field.displayName() + "\".", operator.start(), operator.end());
        }

        if ("IN".equals(op) || "NOT IN".equals(op)) {
            return parseIn(field, fieldToken, operator);
        }
        if ("BETWEEN".equals(op)) {
            return parseBetween(field, fieldToken, operator);
        }
        if (field != null && field.type() == FieldType.DATE) {
            return parseDateSingle(field, fieldToken, operator);
        }
        return parseSingle(field, fieldToken, operator);
    }

    private String parseSingle(FieldDefinition field, Token fieldToken, Token operator) {
        Token value = peek();
        if (value == null || (value.type() != TokenType.WORD && value.type() != TokenType.QUOTED)) {
            issue("Expected a value after \"" + operator.raw() + "\".",
                    value == null ? operator.end() : value.start(),
                    value == null ? operator.end() : value.end());
            return "";
        }
        position++;
        validateValue(field, value);
        if (field != null) {
            criteria.add(new Criterion(field.mappedName(), field.displayName(), field.entityName(),
                    field.columnId(), field.type(), operator.value().toUpperCase(Locale.ROOT),
                    List.of(value.value())));
        }
        if ("~".equalsIgnoreCase(operator.value()) || "!~".equalsIgnoreCase(operator.value())) {
            String parameterName = nextParameterName();
            parameters.put(parameterName, "%" + escapeLikeValue(value.value().toLowerCase(Locale.ROOT)) + "%");
            String jpqlOperator = "~".equalsIgnoreCase(operator.value()) ? "LIKE" : "NOT LIKE";
            if (field != null && field.type() == FieldType.STRING) {
                return "LOWER(" + jpqlField(field, fieldToken) + ") " + jpqlOperator
                        + " :" + parameterName + " ESCAPE '\\'";
            }
            return jpqlField(field, fieldToken) + " " + jpqlOperator
                    + " :" + parameterName + " ESCAPE '\\'";
        }
        String parameterName = nextParameterName();
        parameters.put(parameterName, parameterValue(field, value.value()));
        if (field != null && field.type() == FieldType.STRING) {
            parameters.put(parameterName, value.value().toLowerCase(Locale.ROOT));
            String jpqlOperator = operator.value();
            if ("=".equals(jpqlOperator)) {
                return "LOWER(" + jpqlField(field, fieldToken) + ") = :" + parameterName;
            }
            if ("!=".equals(jpqlOperator)) {
                return "LOWER(" + jpqlField(field, fieldToken) + ") != :" + parameterName;
            }
        }
        return jpqlField(field, fieldToken) + " " + operator.value() + " :" + parameterName;
    }

    private String parseIn(FieldDefinition field, Token fieldToken, Token operator) {
        if (!peekType(TokenType.LPAREN)) {
            issue("Expected \"(\" after \"" + operator.raw() + "\".",
                    operator.end(), operator.end());
            return "";
        }
        position++;
        List<String> values = new ArrayList<>();
        while (peek() != null && !peekType(TokenType.RPAREN)) {
            Token value = peek();
            if (value.type() != TokenType.WORD && value.type() != TokenType.QUOTED) {
                issue("Expected a value in list, got \"" + value.raw() + "\".", value.start(), value.end());
                position++;
                break;
            }
            position++;
            validateValue(field, value);
            values.add(value.value());
            if (peekType(TokenType.COMMA)) {
                position++;
                continue;
            }
            if (!peekType(TokenType.RPAREN)) {
                issue("Expected \",\" or \")\" in list.", value.end(), value.end());
            }
        }
        if (peekType(TokenType.RPAREN)) {
            position++;
        } else {
            issue("Unclosed \"(\" in IN list.", operator.end(), operator.end());
        }
        if (values.isEmpty()) {
            issue("\"" + operator.raw() + " ()\" list cannot be empty.", operator.start(), operator.end());
        }
        if (field != null) {
            criteria.add(new Criterion(field.mappedName(), field.displayName(), field.entityName(),
                    field.columnId(), field.type(), operator.value().toUpperCase(Locale.ROOT), List.copyOf(values)));
        }
        String parameterName = nextParameterName();
        parameters.put(parameterName, values.stream()
                .map(value -> parameterValue(field, value))
                .toList());
        if (field != null && field.type() == FieldType.STRING) {
            parameters.put(parameterName, values.stream()
                    .map(value -> value.toLowerCase(Locale.ROOT))
                    .toList());
            String fieldExpression = "LOWER(" + jpqlField(field, fieldToken) + ")";
            String jpqlOperator = operator.value();
            if ("NOT IN".equals(jpqlOperator)) {
                return fieldExpression + " NOT IN :" + parameterName;
            }
            return fieldExpression + " IN :" + parameterName;
        }
        return jpqlField(field, fieldToken) + " " + operator.value() + " :" + parameterName;
    }

    private String parseBetween(FieldDefinition field, Token fieldToken, Token operator) {
        ResolvedDate start = parseDateValue(field, operator);
        if (!peekKeyword("AND")) {
            issue("Expected \"AND\" between start and end dates in BETWEEN range.",
                    operator.end(), operator.end());
            return "";
        }
        position++;
        ResolvedDate end = parseDateValue(field, operator);
        if (start.resolved() != null && end.resolved() != null
                && start.resolved().isAfter(end.resolved())) {
            issue("Range start date (" + start.resolved() + ") cannot be after end date (" + end.resolved() + ").",
                    start.start(), end.end());
        }
        if (field != null) {
            criteria.add(new Criterion(field.mappedName(), field.displayName(), field.entityName(),
                    field.columnId(), field.type(), "BETWEEN",
                    List.of(start.resolved() == null ? "" : start.resolved().toString(),
                            end.resolved() == null ? "" : end.resolved().toString())));
        }
        String startParameter = nextParameterName();
        String endParameter = nextParameterName();
        parameters.put(startParameter, start.resolved());
        parameters.put(endParameter, end.resolved());
        return jpqlField(field, fieldToken) + " BETWEEN :" + startParameter + " AND :" + endParameter;
    }

    private String parseDateSingle(FieldDefinition field, Token fieldToken, Token operator) {
        ResolvedDate date = parseDateValue(field, operator);
        if (field != null) {
            criteria.add(new Criterion(field.mappedName(), field.displayName(), field.entityName(),
                    field.columnId(), field.type(), operator.value(), List.of(
                    date.resolved() == null ? "" : date.resolved().toString())));
        }
        String parameterName = nextParameterName();
        parameters.put(parameterName, date.resolved());
        return jpqlField(field, fieldToken) + " " + operator.value() + " :" + parameterName;
    }

    private ResolvedDate parseDateValue(FieldDefinition field, Token previous) {
        Token token = peek();
        if (token == null) {
            issue("Expected a date or TODAY expression after \"" + previous.raw() + "\".",
                    previous.end(), previous.end());
            return new ResolvedDate(null, previous.end(), previous.end());
        }
        if (token.type() == TokenType.LPAREN) {
            position++;
            ResolvedDate result = parseTodayExpression();
            if (!peekType(TokenType.RPAREN)) {
                issue("Expected closing \")\" after TODAY expression.", token.start(), token.end());
            } else {
                position++;
            }
            return new ResolvedDate(result.resolved(), token.start(), result.end());
        }
        if (token.type() == TokenType.WORD || token.type() == TokenType.QUOTED) {
            if (token.value().toUpperCase(Locale.ROOT).startsWith("TODAY")) {
                ResolvedDate today = parseTodayToken(token);
                return today;
            }
            position++;
            try {
                LocalDate date = LocalDate.parse(token.value());
                return new ResolvedDate(date, token.start(), token.end());
            } catch (Exception ex) {
                issue("\"" + token.value() + "\" must be a valid date (YYYY-MM-DD) or TODAY expression"
                        + (field == null ? "." : " for \"" + field.displayName() + "\"."),
                        token.start(), token.end());
                return new ResolvedDate(null, token.start(), token.end());
            }
        }
        issue("Expected a date or TODAY expression, got \"" + token.raw() + "\".",
                token.start(), token.end());
        position++;
        return new ResolvedDate(null, token.start(), token.end());
    }

    private ResolvedDate parseTodayExpression() {
        Token token = peek();
        if (token == null) {
            issue("Expected \"TODAY\".", 0, 0);
            return new ResolvedDate(null, 0, 0);
        }
        return parseTodayToken(token);
    }

    private ResolvedDate parseTodayToken(Token token) {
        String value = token.value();
        position++;
        int offset = 0;
        java.util.regex.Matcher compact = Pattern.compile("^TODAY([+-])(\\d+)$", Pattern.CASE_INSENSITIVE)
                .matcher(value);
        if (compact.matches()) {
            offset = Integer.parseInt(compact.group(2)) * (compact.group(1).equals("-") ? -1 : 1);
        } else if (value.equalsIgnoreCase("TODAY")) {
            Token next = peek();
            if (next != null && next.type() == TokenType.WORD
                    && (next.value().equals("+") || next.value().equals("-"))) {
                int sign = next.value().equals("-") ? -1 : 1;
                position++;
                next = peek();
                if (next != null && next.type() == TokenType.WORD
                        && next.value().matches("\\d+")) {
                    offset = sign * Integer.parseInt(next.value());
                    position++;
                } else {
                    issue("Expected a whole number of days after \"" + (sign < 0 ? "-" : "+") + "\".",
                            next == null ? token.end() : next.start(),
                            next == null ? token.end() : next.end());
                }
            } else if (next != null && next.type() == TokenType.WORD
                    && next.value().matches("[+-]\\d+")) {
                int sign = next.value().startsWith("-") ? -1 : 1;
                offset = sign * Integer.parseInt(next.value().substring(1));
                position++;
            }
        } else {
            issue("Invalid TODAY expression \"" + value + "\".", token.start(), token.end());
            return new ResolvedDate(null, token.start(), token.end());
        }
        return new ResolvedDate(LocalDate.now().plusDays(offset), token.start(), token.end());
    }

    private void parseOrderBy() {
        if (!peekKeyword("BY")) {
            issue("Expected \"BY\" after \"ORDER\".", 0, 0);
            return;
        }
        position++;
        Set<String> usedSortFields = new HashSet<>();
        while (position < tokens.size()) {
            Token fieldToken = peek();
            if (fieldToken == null || (fieldToken.type() != TokenType.WORD
                    && fieldToken.type() != TokenType.QUOTED)) {
                issue("Expected a field name in ORDER BY.", 0, 0);
                return;
            }
            position++;
            FieldDefinition field = fields.get(fieldToken.value().toLowerCase(Locale.ROOT));
            if (field == null) {
                issue("Unknown field \"" + fieldToken.value() + "\" in ORDER BY.",
                        fieldToken.start(), fieldToken.end());
            } else if (!field.isSortable()) {
                issue("Field \"" + field.displayName() + "\" is not sortable.",
                        fieldToken.start(), fieldToken.end());
            } else {
                String direction = "ASC";
                if (peek() != null && peek().type() == TokenType.WORD) {
                    if (peek().value().equalsIgnoreCase("ASC")
                            || peek().value().equalsIgnoreCase("DESC")) {
                        direction = peek().value().toUpperCase(Locale.ROOT);
                        position++;
                    } else if (!peekType(TokenType.COMMA)) {
                        issue("Invalid sort direction \"" + peek().raw()
                                + "\" for field \"" + field.displayName() + "\".",
                                peek().start(), peek().end());
                        position++;
                    }
                }
                if (!usedSortFields.add(field.columnId().toLowerCase(Locale.ROOT))) {
                    issue("Field \"" + field.displayName()
                            + "\" cannot be used more than once in ORDER BY.",
                            fieldToken.start(), fieldToken.end());
                } else {
                    sortCriteria.add(new SortCriterion(field.displayName(), field.columnId(), direction));
                }
            }
            if (peekType(TokenType.COMMA)) {
                position++;
                continue;
            }
            break;
        }
    }

    private String escapeLikeValue(String value) {
        return value
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }

    private void validateValue(FieldDefinition field, Token value) {
        if (field == null) {
            return;
        }
        if (field.type() == FieldType.NUMBER) {
            try {
                Double.parseDouble(value.value());
            } catch (NumberFormatException ex) {
                issue("\"" + value.value() + "\" is not a valid number for \"" + field.displayName() + "\".",
                        value.start(), value.end());
            }
        } else if (field.type() == FieldType.STRING && field.regex() != null && !field.regex().isBlank()) {
            try {
                if (!Pattern.compile(field.regex()).matcher(value.value()).matches()) {
                    issue(field.regexErrorMessage() == null
                                    ? "\"" + value.value() + "\" does not match required format."
                                    : field.regexErrorMessage(),
                            value.start(), value.end());
                }
            } catch (Exception ex) {
                issue("Invalid regex configured for \"" + field.displayName() + "\".",
                        value.start(), value.end());
            }
        }
    }

    private String jpqlField(FieldDefinition field, Token fieldToken) {
        if (field != null && field.entityName() != null && !field.entityName().isBlank()) {
            String qualifier = entityAliases.getOrDefault(field.entityName(), field.entityName());
            return qualifier + "." + field.columnId();
        }
        return fieldToken.value();
    }

    private String jpqlLiteral(FieldDefinition field, String value) {
        if (field != null && field.type() == FieldType.NUMBER) {
            return value;
        }
        return "'" + value.replace("'", "''") + "'";
    }

    private String nextParameterName() {
        return "p" + parameters.size();
    }

    private Object parameterValue(FieldDefinition field, String value) {
        if (field != null && field.type() == FieldType.NUMBER) {
            try {
                return new BigDecimal(value);
            } catch (NumberFormatException ex) {
                return value;
            }
        }
        if (field != null && field.type() == FieldType.DATE) {
            return LocalDate.parse(value);
        }
        return value;
    }

    private FilterExpression buildFilterExpression(String input) {
        if (input == null || input.isBlank()) {
            return null;
        }
        ExpressionCursor cursor = new ExpressionCursor();
        return parseFilterOrExpression(cursor);
    }

    private FilterExpression parseFilterOrExpression(ExpressionCursor cursor) {
        FilterExpression expression = parseFilterAndExpression(cursor);
        while (cursor.position < tokens.size() && peekKeywordForCursor(cursor, "OR")) {
            cursor.position++;
            expression = FilterExpression.or(expression, parseFilterAndExpression(cursor));
        }
        return expression;
    }

    private FilterExpression parseFilterAndExpression(ExpressionCursor cursor) {
        FilterExpression expression = parseFilterPrimary(cursor);
        while (cursor.position < tokens.size() && peekKeywordForCursor(cursor, "AND")) {
            cursor.position++;
            expression = FilterExpression.and(expression, parseFilterPrimary(cursor));
        }
        return expression;
    }

    private FilterExpression parseFilterPrimary(ExpressionCursor cursor) {
        if (cursor.position >= tokens.size()
                || peekKeywordForCursor(cursor, "ORDER")
                || peekKeywordForCursor(cursor, "BY")) {
            return null;
        }
        Token token = tokens.get(cursor.position);
        if (token.type() == TokenType.LPAREN) {
            cursor.position++;
            FilterExpression expression = parseFilterOrExpression(cursor);
            if (cursor.position < tokens.size()
                    && tokens.get(cursor.position).type() == TokenType.RPAREN) {
                cursor.position++;
            }
            return expression;
        }
        if (token.type() != TokenType.WORD && token.type() != TokenType.QUOTED) {
            cursor.position++;
            return null;
        }
        cursor.position++;
        if (cursor.position >= tokens.size()) {
            return null;
        }
        Token operator = tokens.get(cursor.position++);
        String operatorValue = operator.value().toUpperCase(Locale.ROOT);
        consumeFilterValues(cursor, operatorValue);

        if (cursor.criterionIndex >= criteria.size()) {
            return null;
        }
        Criterion criterion = criteria.get(cursor.criterionIndex++);
        return FilterExpression.criterion(criterion);
    }

    private void consumeFilterValues(ExpressionCursor cursor, String operator) {
        if ("IN".equals(operator) || "NOT IN".equals(operator)) {
            if (cursor.position < tokens.size()
                    && tokens.get(cursor.position).type() == TokenType.LPAREN) {
                cursor.position++;
                while (cursor.position < tokens.size()
                        && tokens.get(cursor.position).type() != TokenType.RPAREN) {
                    cursor.position++;
                }
                if (cursor.position < tokens.size()) {
                    cursor.position++;
                }
            }
            return;
        }
        if ("BETWEEN".equals(operator)) {
            consumeFilterDateValue(cursor);
            if (cursor.position < tokens.size()
                    && peekKeywordForCursor(cursor, "AND")) {
                cursor.position++;
            }
            consumeFilterDateValue(cursor);
            return;
        }
        if (cursor.position < tokens.size()) {
            consumeFilterDateValue(cursor);
        }
    }

    private void consumeFilterDateValue(ExpressionCursor cursor) {
        if (cursor.position >= tokens.size()) {
            return;
        }
        Token token = tokens.get(cursor.position);
        if (token.type() == TokenType.LPAREN) {
            cursor.position++;
            while (cursor.position < tokens.size()
                    && tokens.get(cursor.position).type() != TokenType.RPAREN) {
                cursor.position++;
            }
            if (cursor.position < tokens.size()) {
                cursor.position++;
            }
            return;
        }
        cursor.position++;
        if (cursor.position < tokens.size()) {
            Token next = tokens.get(cursor.position);
            if ((token.value().equalsIgnoreCase("TODAY")
                    && (next.type() == TokenType.WORD
                    && (next.value().equals("+") || next.value().equals("-"))))) {
                cursor.position++;
                if (cursor.position < tokens.size()) {
                    cursor.position++;
                }
            } else if (token.value().equalsIgnoreCase("TODAY")
                    && next.type() == TokenType.WORD
                    && next.value().matches("[+-]\\d+")) {
                cursor.position++;
            }
        }
    }

    private boolean peekKeywordForCursor(ExpressionCursor cursor, String keyword) {
        if (cursor.position >= tokens.size()) {
            return false;
        }
        Token token = tokens.get(cursor.position);
        return token.type() == TokenType.WORD
                && token.value().equalsIgnoreCase(keyword);
    }

    private static final class ExpressionCursor {
        private int position;
        private int criterionIndex;
    }

    private String applyFieldMappings(String input) {
        List<Token> fieldTokens = new ArrayList<>();
        for (Token token : tokens) {
            if (token.type() == TokenType.WORD || token.type() == TokenType.QUOTED) {
                FieldDefinition field = fields.get(token.value().toLowerCase(Locale.ROOT));
                if (field != null) {
                    fieldTokens.add(token);
                }
            }
        }
        String output = input;
        for (int i = fieldTokens.size() - 1; i >= 0; i--) {
            Token token = fieldTokens.get(i);
            FieldDefinition field = fields.get(token.value().toLowerCase(Locale.ROOT));
            if (field != null) {
                output = output.substring(0, token.start())
                        + field.mappedName() + output.substring(token.end());
            }
        }
        return output;
    }

    private void requireOperandAfter(String keyword) {
        if (peek() == null) {
            issue("Expected a clause after \"" + keyword + "\".", 0, 0);
        }
    }

    private void issue(String message, int start, int end) {
        issues.add(new ValidationIssue(message, start, end));
    }

    private Token peek() {
        return position >= tokens.size() ? null : tokens.get(position);
    }

    private boolean peekKeyword(String keyword) {
        Token token = peek();
        return token != null && token.type() == TokenType.WORD
                && token.value().equalsIgnoreCase(keyword);
    }

    private boolean keyword(Token token, String keyword) {
        return token != null && token.type() == TokenType.WORD
                && token.value().equalsIgnoreCase(keyword);
    }

    private boolean peekType(TokenType type) {
        Token token = peek();
        return token != null && token.type() == type;
    }

    private List<Token> tokenize(String input) {
        List<Token> result = new ArrayList<>();
        int i = 0;
        while (i < input.length()) {
            char ch = input.charAt(i);
            if (Character.isWhitespace(ch)) {
                i++;
                continue;
            }
            int start = i;
            if (ch == '(') {
                result.add(new Token(TokenType.LPAREN, "(", "(", start, ++i, false));
                continue;
            }
            if (ch == ')') {
                result.add(new Token(TokenType.RPAREN, ")", ")", start, ++i, false));
                continue;
            }
            if (ch == ',') {
                result.add(new Token(TokenType.COMMA, ",", ",", start, ++i, false));
                continue;
            }
            if (ch == '"' || ch == '\'') {
                char quote = ch;
                i++;
                StringBuilder value = new StringBuilder();
                while (i < input.length() && input.charAt(i) != quote) {
                    value.append(input.charAt(i++));
                }
                boolean unclosed = i >= input.length();
                if (!unclosed) {
                    i++;
                }
                result.add(new Token(TokenType.QUOTED, value.toString(),
                        input.substring(start, i), start, i, unclosed));
                continue;
            }
            String two = input.substring(i, Math.min(i + 2, input.length()));
            if (List.of("!=", ">=", "<=", "!~").contains(two)) {
                i += 2;
                result.add(new Token(TokenType.OPERATOR, two, two, start, i, false));
                continue;
            }
            if (List.of("=", ">", "<", "~").contains(String.valueOf(ch))) {
                i++;
                result.add(new Token(TokenType.OPERATOR, String.valueOf(ch),
                        String.valueOf(ch), start, i, false));
                continue;
            }
            while (i < input.length() && !" \t\r\n()=<>!~,\"'".contains(String.valueOf(input.charAt(i)))) {
                i++;
            }
            String raw = input.substring(start, i);
            result.add(new Token(raw.equalsIgnoreCase("IN") || raw.equalsIgnoreCase("BETWEEN")
                    ? TokenType.OPERATOR : TokenType.WORD,
                    raw, raw, start, i, false));
        }

        List<Token> merged = new ArrayList<>();
        for (int j = 0; j < result.size(); j++) {
            Token current = result.get(j);
            Token next = j + 1 < result.size() ? result.get(j + 1) : null;
            if (current.type() == TokenType.WORD && current.value().equalsIgnoreCase("NOT")
                    && next != null && next.type() == TokenType.WORD
                    && next.value().equalsIgnoreCase("IN")) {
                merged.add(new Token(TokenType.OPERATOR, "NOT IN",
                        input.substring(current.start(), next.end()), current.start(), next.end(), false));
                j++;
            } else if (current.type() == TokenType.OPERATOR) {
                merged.add(new Token(current.type(), current.value().toUpperCase(Locale.ROOT),
                        current.raw(), current.start(), current.end(), current.unclosed()));
            } else {
                merged.add(current);
            }
        }
        return merged;
    }

    public static final class Builder {
        private List<FieldDefinition> fields = List.of();
        private FieldSource fieldSource;
        private final Map<String, String> entityAliases = new LinkedHashMap<>();
        private String baseQuery;

        public Builder fields(List<FieldDefinition> fields) {
            this.fields = fields == null ? List.of() : List.copyOf(fields);
            return this;
        }

        public Builder fieldSource(FieldSource fieldSource) {
            this.fieldSource = fieldSource;
            return this;
        }

        public Builder entityAlias(String entityName, String alias) {
            if (entityName == null || entityName.isBlank()) {
                throw new IllegalArgumentException("entityName is required");
            }
            if (alias == null || alias.isBlank()) {
                throw new IllegalArgumentException("alias is required");
            }
            this.entityAliases.put(entityName, alias);
            return this;
        }

        public Builder entityAliases(Map<String, String> aliases) {
            if (aliases != null) {
                aliases.forEach(this::entityAlias);
            }
            return this;
        }

        public Builder baseQuery(String baseQuery) {
            this.baseQuery = baseQuery;
            return this;
        }

        public PrismQlParser build() {
            List<FieldDefinition> resolvedFields =
                    fieldSource == null ? fields : fieldSource.getFields();
            if (resolvedFields == null) {
                throw new IllegalArgumentException("Field definitions are required");
            }
            return new PrismQlParser(resolvedFields, Map.copyOf(entityAliases), baseQuery);
        }
    }

    private enum TokenType {
        WORD, QUOTED, OPERATOR, LPAREN, RPAREN, COMMA
    }

    private record Token(TokenType type, String value, String raw, int start, int end, boolean unclosed) {
    }

    private record ResolvedDate(LocalDate resolved, int start, int end) {
    }
}
