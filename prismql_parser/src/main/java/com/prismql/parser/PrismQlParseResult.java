package com.prismql.parser;

import java.util.List;
import java.util.Map;

public record PrismQlParseResult(
        String originalQuery,
        String mappedQuery,
        String jpqlWhere,
        String jpqlOrderBy,
        List<ValidationIssue> issues,
        List<Criterion> criteria,
        List<SortCriterion> sortCriteria,
        FilterExpression filterExpression,
        Map<String, Object> parameters,
        String baseQuery,
        Map<String, String> entityAliases
) {
    public boolean isValid() {
        return issues.isEmpty();
    }

    public PrismQlParseResult(
            String originalQuery,
            String mappedQuery,
            String jpqlWhere,
            String jpqlOrderBy,
            List<ValidationIssue> issues,
            List<Criterion> criteria,
            List<SortCriterion> sortCriteria,
            FilterExpression filterExpression,
            Map<String, Object> parameters) {
        this(originalQuery, mappedQuery, jpqlWhere, jpqlOrderBy, issues, criteria,
                sortCriteria, filterExpression, parameters, null, Map.of());
    }

    public String baseQuery() {
        return baseQuery;
    }

    public Map<String, String> entityAliases() {
        return entityAliases;
    }

    public String toJpaQuery() {
        if (baseQuery == null || baseQuery.isBlank()) {
            return toJpaQuery("e");
        }
        return appendWhereAndOrder(baseQuery.trim());
    }

    public String toJpaQuery(String entityName) {
        if (baseQuery != null && !baseQuery.isBlank()) {
            return appendWhereAndOrder(baseQuery.trim());
        }
        StringBuilder jpql = new StringBuilder("SELECT e FROM ").append(entityName).append(" e");
        if (!jpqlWhere.isBlank()) {
            jpql.append(" WHERE ").append(jpqlWhere);
        }
        if (!jpqlOrderBy.isBlank()) {
            jpql.append(" ORDER BY ").append(jpqlOrderBy);
        }
        return jpql.toString();
    }

    private String appendWhereAndOrder(String query) {
        String result = query.endsWith(";") ? query.substring(0, query.length() - 1).trim() : query;
        result = result.replaceAll("(?is)\\s+ORDER\\s+BY\\s+.*$", "");

        if (!jpqlWhere.isBlank()) {
            if (result.matches("(?is).*\\bWHERE\\b.*")) {
                result += " AND (" + jpqlWhere + ")";
            } else {
                result += " WHERE " + jpqlWhere;
            }
        }
        if (!jpqlOrderBy.isBlank()) {
            result += " ORDER BY " + jpqlOrderBy;
        }
        return result;
    }
}
