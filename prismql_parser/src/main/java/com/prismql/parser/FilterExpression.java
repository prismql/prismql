package com.prismql.parser;

/**
 * Represents a parsed boolean filter expression while preserving AND, OR, and grouping precedence.
 */
public record FilterExpression(
        String operator,
        Criterion criterion,
        FilterExpression left,
        FilterExpression right
) {
    public static FilterExpression criterion(Criterion criterion) {
        return new FilterExpression(null, criterion, null, null);
    }

    public static FilterExpression and(FilterExpression left, FilterExpression right) {
        return new FilterExpression("AND", null, left, right);
    }

    public static FilterExpression or(FilterExpression left, FilterExpression right) {
        return new FilterExpression("OR", null, left, right);
    }

    public boolean isCriterion() {
        return criterion != null;
    }

    public boolean isAnd() {
        return "AND".equalsIgnoreCase(operator);
    }

    public boolean isOr() {
        return "OR".equalsIgnoreCase(operator);
    }
}
