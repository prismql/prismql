package com.prismql.parser;

import java.util.List;

public record PrismQlParseResult(
        String originalQuery,
        String mappedQuery,
        String jpqlWhere,
        String jpqlOrderBy,
        List<ValidationIssue> issues,
        List<Criterion> criteria,
        List<SortCriterion> sortCriteria,
        FilterExpression filterExpression
) {
    public boolean isValid() {
        return issues.isEmpty();
    }

    public String toJpaQuery(String entityName) {
        StringBuilder jpql = new StringBuilder("SELECT e FROM ").append(entityName).append(" e");
        if (!jpqlWhere.isBlank()) {
            jpql.append(" WHERE ").append(jpqlWhere);
        }
        if (!jpqlOrderBy.isBlank()) {
            jpql.append(" ORDER BY ").append(jpqlOrderBy);
        }
        return jpql.toString();
    }
}
