package com.prismql.parser;

import java.util.List;

public record Criterion(
        String fieldName,
        String displayName,
        String entityName,
        String columnName,
        FieldType fieldType,
        String operator,
        List<String> values
) {
}
